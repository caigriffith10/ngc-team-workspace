import { NextResponse } from "next/server"
import { COOKIE_NAME } from "@/lib/auth"
import { readDB, writeDB } from "@/lib/db"
import { RECOVERY_HINT, clientIp, tryRecoveryCode } from "@/lib/recovery"
import { fail, guard } from "@/lib/session"

// Admin only: lock down this account (use it if you think the login has leaked). Needs the recovery code AND typing "proceed".
// Everyone signed in with it is signed out at once, and from then on the account only shows
// "locked for security reasons" until the recovery code is entered (see ./unlock).
export async function POST(request: Request) {
  const g = await guard(true)
  if ("res" in g) return g.res
  const b = await request.json().catch(() => null)
  if (String(b?.confirm ?? "").trim().toLowerCase() !== "proceed") return fail('Type "proceed" to lock this account down.')
  const db = await readDB("accounts", "throttle")
  const acct = db.accounts.find((a) => a.id === g.user.id)
  if (!acct) return fail("Account not found.", 404)
  const r = tryRecoveryCode(db, g.user.id, clientIp(request), b?.recoveryCode)
  if (r !== "ok") {
    await writeDB(db) // saves the wrong-guess count
    return fail(r === "locked" ? "Too many wrong recovery codes. Wait 15 minutes and try again." : `That recovery code isn't right. ${RECOVERY_HINT}`, r === "locked" ? 429 : 403)
  }
  acct.locked = true
  acct.sv = (acct.sv ?? 0) + 1 // ends every session on this account, including any that a leaked login started
  await writeDB(db)
  const res = NextResponse.json({ ok: true })
  res.cookies.set(COOKIE_NAME, "", { httpOnly: true, path: "/", maxAge: 0 })
  return res
}
