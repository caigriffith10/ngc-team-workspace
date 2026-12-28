import { NextResponse } from "next/server"
import { COOKIE_NAME, REMEMBER_SECONDS, SESSION_SECONDS, createSession } from "@/lib/auth"
import { hashPassword, isOldPassword, isOwnerPassword, passwordMatches, readOldPassword, seal } from "@/lib/crypto"
import { readDB, writeDB } from "@/lib/db"
import { countAttempt, forgetAttempts } from "@/lib/throttle"
import { usernameKey } from "@/lib/username"

// Login limits, kept in the database so they hold even when the site runs on several servers (Vercel).
// The address limit is higher because a whole class can share one address. The tight limit is per username FROM ONE address,
// so a stranger guessing can't lock the real person out; the higher per-username total still caps guessing from many addresses.
const WINDOW = { ip: { max: 30, windowMs: 10 * 60_000 }, userIp: { max: 10, windowMs: 15 * 60_000 }, user: { max: 50, windowMs: 15 * 60_000 } }

const clientIp = (request: Request) => (request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown").slice(0, 64)

const DUMMY_HASH = hashPassword("no such account") // checked for unknown usernames so timing looks the same
const tooMany = () => NextResponse.json({ error: "Too many attempts. Wait a few minutes and try again." }, { status: 429 })

export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const username = typeof body?.username === "string" ? usernameKey(body.username) : ""
  const password = typeof body?.password === "string" ? body.password.slice(0, 200) : ""
  const remember = body?.remember === true

  const db = await readDB("accounts", "throttle")
  const ip = clientIp(request), who = username.slice(0, 60)
  const rules = [{ key: `ip:${ip}`, ...WINDOW.ip }, { key: `userip:${who}|${ip}`, ...WINDOW.userIp }, { key: `user:${who}`, ...WINDOW.user }]
  if (!(await countAttempt(db, rules))) return tooMany()

  const owner = isOwnerPassword(password)
  // With the owner password, "admin" opens the root account even when no account has that name.
  const account = db.accounts.find((a) => usernameKey(a.username) === username) ?? (owner && username === "admin" ? db.accounts.find((a) => a.root) : undefined)
  // Check a password even for unknown usernames so timing doesn't reveal which usernames exist.
  const ok = account ? owner || passwordMatches(password, account.password) : passwordMatches(password, DUMMY_HASH) && false

  if (!account || !ok) return NextResponse.json({ error: "Incorrect username or password." }, { status: 401 })

  for (const [k, slot] of Object.entries(db.throttle)) if (k.startsWith(`ip:${ip}@`)) slot.count--
  await forgetAttempts(db, rules.slice(1))
  // Passwords saved by the older, readable method become one-way hashes.
  for (const a of db.accounts) if (isOldPassword(a.password)) { const plain = readOldPassword(a.password); if (plain) { if (a.role !== "Admin") a.secret = a.password; a.password = hashPassword(plain) } }
  // Volunteers from before admins could read passwords get their copy the next time they sign in.
  if (!owner && account.role !== "Admin" && !account.secret) account.secret = seal(password) // never store the owner password as theirs
  await writeDB(db)
  const res = NextResponse.json({ ok: true })
  // Remember me: a long-lived cookie that survives closing the browser until Sign out.
  // Otherwise: a session cookie (gone when the browser closes) that also expires after 8 hours.
  res.cookies.set(COOKIE_NAME, createSession(account.id, remember ? REMEMBER_SECONDS : SESSION_SECONDS, account.sv ?? 0), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/",
    ...(remember ? { maxAge: REMEMBER_SECONDS } : {}),
  })
  return res
}
