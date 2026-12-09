import { NextResponse } from "next/server"
import { readDB, writeDB } from "@/lib/db"
import { RECOVERY_HINT, clientIp, tryRecoveryCode } from "@/lib/recovery"
import { fail, getUser } from "@/lib/session"

// Open a locked account with the recovery code. This is the only thing a locked account can do (besides signing out).
export async function POST(request: Request) {
  const user = await getUser()
  if (!user) return fail("Not signed in.", 401)
  const b = await request.json().catch(() => null)
  const db = await readDB("accounts", "throttle")
  const acct = db.accounts.find((a) => a.id === user.id)
  if (!acct?.locked) return NextResponse.json({ ok: true })
  const r = tryRecoveryCode(db, user.id, clientIp(request), b?.code)
  if (r !== "ok") {
    await writeDB(db) // saves the wrong-guess count
    return fail(r === "locked" ? "Too many wrong recovery codes. Wait 15 minutes and try again." : `That recovery code isn't right. ${RECOVERY_HINT}`, r === "locked" ? 429 : 403)
  }
  delete acct.locked
  await writeDB(db)
  return NextResponse.json({ ok: true })
}
