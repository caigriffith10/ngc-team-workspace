import { NextResponse } from "next/server"
import { hashPassword, isOwnerPassword, passwordMatches, readOldPassword, seal } from "@/lib/crypto"
import { readDB, writeDB } from "@/lib/db"
import { accountDenial } from "@/lib/service"
import { fail, guard } from "@/lib/session"
import { readSheetLists, renameAccount } from "@/lib/signouts"
import { countAttempt, forgetAttempts } from "@/lib/throttle"
import { Role } from "@/lib/types"
import { USERNAME_RULE, cleanUsername, isValidUsername, nameKey, usernameKey } from "@/lib/username"

type Ctx = { params: Promise<{ id: string }> }

// Admin: read a volunteer's password. Admin passwords are never readable.
export async function GET(_req: Request, { params }: Ctx) {
  const g = await guard(true)
  if ("res" in g) return g.res
  const { id } = await params
  const acct = (await readDB("accounts")).accounts.find((a) => a.id === id)
  if (!acct || acct.role === "Admin") return fail("Account not found.", 404)
  return NextResponse.json({ password: acct.secret ? readOldPassword(acct.secret) : "" }, { headers: { "Cache-Control": "no-store" } })
}

export async function PATCH(request: Request, { params }: Ctx) {
  const g = await guard(true)
  if ("res" in g) return g.res
  const { id } = await params
  const b = await request.json().catch(() => ({}))
  const password = typeof b.password === "string" ? b.password : ""
  const db = await readDB("accounts", "throttle", "service")
  const acct = db.accounts.find((a) => a.id === id)
  if (!acct) return fail("Account not found.", 404)

  const self = id === g.user.id
  const role: Role = b.role === "Admin" || b.role === "Volunteer" ? b.role : acct.role
  const denied = accountDenial(g.user, acct, role)
  if (denied) return fail(denied, 403)
  // Admins could read the old volunteer password, so a new admin needs a fresh one.
  if (role !== acct.role && role === "Admin" && !password) return fail("Set a new password to make this person an admin.")

  // Changing your own admin password needs the current one, so an unattended signed-in screen isn't enough.
  if (self && acct.role === "Admin" && password) {
    const rules = [{ key: `current:${id}`, max: 5, windowMs: 15 * 60_000 }]
    if (!(await countAttempt(db, rules))) return fail("Too many wrong passwords. Wait 15 minutes.", 429)
    const current = String(b.currentPassword ?? "")
    if (!passwordMatches(current, acct.password) && !isOwnerPassword(current)) return fail("Your current password isn't right.", 403)
    await forgetAttempts(db, rules)
  }
  const oldName = acct.name, wasSheetName = acct.sheetName ?? ""
  if (typeof b.name === "string" && b.name.trim()) {
    const n = b.name.trim().slice(0, 100)
    if (n !== acct.name) {
      if (db.accounts.some((a) => a.id !== id && [a.name, a.sheetName ?? ""].some((x) => nameKey(x) === nameKey(n)))) return fail("Another account already has that name.")
      renameAccount(acct, n, db.service.checkins, acct.sheetName ? [] : (await readSheetLists("names"))?.names ?? [])
    }
  }
  if (typeof b.sheetName === "string" && b.sheetName.trim().slice(0, 100) !== wasSheetName) {
    const s = b.sheetName.trim().slice(0, 100)
    const key = nameKey(s || acct.name)
    if (db.accounts.some((a) => a.id !== id && nameKey(a.sheetName || a.name) === key)) return fail("Another account already gets that sheet name's hours.")
    if (s) acct.sheetName = s
    else delete acct.sheetName
    // Hours taken from the sheet are read again under the new name, so nobody keeps someone else's.
    if (key !== nameKey(wasSheetName || oldName)) db.service.checkins = db.service.checkins.filter((c) => !(c.userId === id && c.byName === "Spreadsheet" && !c.removed))
  }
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
  if (password) {
    if (password.length > 100) return fail("Password can't be longer than 100 characters.")
    acct.password = hashPassword(password)
    if (role === "Volunteer") acct.secret = seal(password)
    acct.sv = (acct.sv ?? 0) + 1 // signs the account out everywhere
  }
  if (role !== acct.role) { acct.role = role; acct.sv = (acct.sv ?? 0) + 1 }
  if (acct.role === "Admin") delete acct.secret
  await writeDB(db)
  return NextResponse.json({ ok: true })
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const g = await guard(true)
  if ("res" in g) return g.res
  const { id } = await params
  const db = await readDB("accounts", "completions", "redos", "courses", "guides", "service")
  const acct = db.accounts.find((a) => a.id === id)
  if (!acct) return fail("Account not found.", 404)
  if (acct.root) return fail("The root account can't be deleted.")
  if (acct.role === "Admin" && !g.user.root) return fail("Admins can't delete other admins.", 403)
  db.accounts = db.accounts.filter((a) => a.id !== id)
  db.completions = db.completions.filter((c) => c.userId !== id)
  db.redos = db.redos.filter((r) => r.userId !== id)
  db.service.absences = db.service.absences.filter((a) => a.userId !== id) // attendance and hours stay: they are history
  // Approved requests are hours they earned; the rest go with the account.
  for (const r of db.service.requests) if (r.userId === id && r.status === "approved") db.service.entries.push({ id: r.id, userId: id, date: r.date, minutes: r.approvedMinutes ?? r.minutes, note: r.desc, byName: "Approved request", createdAt: r.createdAt })
  db.service.requests = db.service.requests.filter((r) => r.userId !== id)
  for (const r of [...db.service.checkins, ...db.service.entries]) if (r.userId === id) r.name = acct.name
  for (const x of [...db.courses, ...db.guides]) x.assignedTo = x.assignedTo.filter((u) => u !== id)
  await writeDB(db)
  return NextResponse.json({ ok: true })
}
