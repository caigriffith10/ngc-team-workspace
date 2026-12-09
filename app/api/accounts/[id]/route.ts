import { NextResponse } from "next/server"
import { decryptPassword, encryptPassword } from "@/lib/crypto"
import { readDB, writeDB } from "@/lib/db"
import { notify } from "@/lib/notify"
import { RECOVERY_HINT, clientIp, tryRecoveryCode } from "@/lib/recovery"
import { fail, guard } from "@/lib/session"
import { BUILT_IN_ROLES } from "@/lib/types"
import { USERNAME_RULE, cleanUsername, isValidUsername, usernameKey } from "@/lib/username"

type Ctx = { params: Promise<{ id: string }> }

export async function PATCH(request: Request, { params }: Ctx) {
  const g = await guard(true)
  if ("res" in g) return g.res
  const { id } = await params
  const b = await request.json().catch(() => ({}))
  let passwordSame = false
  const db = await readDB("accounts", "customRoles", "notifications", "throttle")
  const acct = db.accounts.find((a) => a.id === id)
  if (!acct) return fail("Account not found.", 404)

  // Protecting the admin account: changing its username or password needs the recovery code.
  // (Checked before anything is changed, so a wrong code changes nothing.)
  const newUsername = typeof b.username === "string" ? cleanUsername(b.username) : acct.username
  const realPasswordChange = typeof b.password === "string" && b.password !== "" && b.password !== decryptPassword(acct.password)
  const touchesAdmin = acct.role === "Admin" && (newUsername !== acct.username || realPasswordChange)
  if (touchesAdmin) {
    const r = tryRecoveryCode(db, g.user.id, clientIp(request), b.recoveryCode)
    if (r !== "ok") {
      await writeDB(db) // saves the wrong-guess count (nothing else has been changed yet)
      return fail(r === "locked" ? "Too many wrong recovery codes. Wait 15 minutes and try again." : `That recovery code isn't right. ${RECOVERY_HINT}`, r === "locked" ? 429 : 403)
    }
  }
  const before = { name: acct.name, username: acct.username, email: acct.email, role: acct.role }
  const tell = (text: string) => { if (id !== g.user.id) notify(db.notifications, id, text) } // an admin editing their own account isn't news

  if (typeof b.name === "string" && b.name.trim()) acct.name = b.name.trim().slice(0, 100)
  if (typeof b.email === "string") {
    const e = b.email.trim().slice(0, 200)
    if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return fail("That email doesn't look right.")
    acct.email = e
  }
  if (typeof b.username === "string") {
    const u = cleanUsername(b.username)
    if (!isValidUsername(u)) return fail(USERNAME_RULE)
    if (db.accounts.some((a) => a.id !== id && usernameKey(a.username) === usernameKey(u))) return fail("That username is already taken.")
    acct.username = u
  }
  if (b.role !== undefined) {
    if (typeof b.role !== "string" || ![...BUILT_IN_ROLES, ...db.customRoles.map((r) => r.name)].includes(b.role)) return fail("Pick a role.")
    if (b.role === "Admin" && acct.role !== "Admin") return fail("There is only one admin account, and it already exists. No one else can be made an admin.")
    if (acct.role === "Admin" && b.role !== "Admin") return fail("The admin account's role can't be changed.")
    if (id === g.user.id && b.role !== acct.role) return fail("You can't change your own role.")
    acct.role = b.role
  }
  if (typeof b.password === "string" && b.password !== "") {
    if (b.password.length < 6 || b.password.length > 100) return fail("Password must be 6-100 characters.")
    // The edit form sends the current password back unchanged, so only a real change signs the person out everywhere.
    if (b.password !== decryptPassword(acct.password)) acct.sv = (acct.sv ?? 0) + 1
    else passwordSame = true
    acct.password = encryptPassword(b.password)
  }
  // Tell the person what an admin changed (neutral wording, no names).
  // Username and password are never repeated here: the person is told to ask leadership for the new details.
  if (acct.role !== before.role) tell(`Your role was changed by admin, from ${before.role} to ${acct.role}.`)
  if (acct.name !== before.name) tell(`Your display name was changed by admin to "${acct.name}".`)
  if (acct.username !== before.username) tell("Your username was changed by admin. Contact leadership for new information.")
  if (acct.email !== before.email) tell(acct.email ? "The email on your account was changed by admin." : "The email on your account was removed by admin.")
  if (typeof b.password === "string" && b.password !== "" && !passwordSame) tell("Your password was changed by admin. Contact leadership for new information.")
  await writeDB(db)
  return NextResponse.json({ ok: true })
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const g = await guard(true)
  if ("res" in g) return g.res
  const { id } = await params
  if (id === g.user.id) return fail("You can't delete your own account.")
  if ((await readDB("accounts")).accounts.find((a) => a.id === id)?.role === "Admin") return fail("The admin account can't be deleted.")
  const db = await readDB("accounts", "completions", "attendance", "redos", "courses", "notifications")
  db.notifications = db.notifications.filter((n) => n.userId !== id)
  db.accounts = db.accounts.filter((a) => a.id !== id)
  db.completions = db.completions.filter((c) => c.userId !== id)
  db.attendance = db.attendance.filter((r) => (r as { userId?: string }).userId !== id)
  db.redos = db.redos.filter((r) => r.userId !== id)
  for (const c of db.courses) c.assignedTo = c.assignedTo.filter((u) => u !== id)
  await writeDB(db)
  return NextResponse.json({ ok: true })
}
