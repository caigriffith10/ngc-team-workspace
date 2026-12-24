import { NextResponse } from "next/server"
import { hashPassword, passwordMatches } from "@/lib/crypto"
import { readDB, writeDB } from "@/lib/db"
import { fail, guard } from "@/lib/session"
import { countAttempt, forgetAttempts } from "@/lib/throttle"
import { USERNAME_RULE, cleanUsername, isValidUsername, nameKey, usernameKey } from "@/lib/username"

type Ctx = { params: Promise<{ id: string }> }

export async function PATCH(request: Request, { params }: Ctx) {
  const g = await guard(true)
  if ("res" in g) return g.res
  const { id } = await params
  const b = await request.json().catch(() => ({}))
  const password = typeof b.password === "string" ? b.password : ""
  const db = await readDB("accounts", "throttle")
  const acct = db.accounts.find((a) => a.id === id)
  if (!acct) return fail("Account not found.", 404)

  // Changing the admin's own password needs the current one, so an unattended signed-in screen isn't enough.
  if (acct.role === "Admin" && password) {
    const rules = [{ key: `current:${id}`, max: 5, windowMs: 15 * 60_000 }]
    if (!(await countAttempt(db, rules))) return fail("Too many wrong passwords. Wait 15 minutes.", 429)
    if (!passwordMatches(String(b.currentPassword ?? ""), acct.password)) return fail("Your current password isn't right.", 403)
    await forgetAttempts(db, rules)
  }
  if (typeof b.name === "string" && b.name.trim()) {
    const n = b.name.trim().slice(0, 100)
    if (n !== acct.name && db.accounts.some((a) => a.id !== id && nameKey(a.name) === nameKey(n))) return fail("Another account already has that name.")
    acct.name = n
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
    if (password.length < (acct.role === "Admin" ? 10 : 8) || password.length > 100) return fail(`Password must be ${acct.role === "Admin" ? 10 : 8}-100 characters.`)
    acct.password = hashPassword(password)
    acct.sv = (acct.sv ?? 0) + 1 // signs the account out everywhere
  }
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
  if (acct.role === "Admin") return fail("The admin account can't be deleted.")
  db.accounts = db.accounts.filter((a) => a.id !== id)
  db.completions = db.completions.filter((c) => c.userId !== id)
  db.redos = db.redos.filter((r) => r.userId !== id)
  db.service.absences = db.service.absences.filter((a) => a.userId !== id) // attendance and hours stay: they are history
  for (const r of [...db.service.checkins, ...db.service.entries]) if (r.userId === id) r.name = acct.name
  for (const x of [...db.courses, ...db.guides]) x.assignedTo = x.assignedTo.filter((u) => u !== id)
  await writeDB(db)
  return NextResponse.json({ ok: true })
}
