import { NextResponse } from "next/server"
import { readDB, writeDB } from "@/lib/db"
import { RECOVERY_HINT, clientIp, tryRecoveryCode } from "@/lib/recovery"
import { fail, guard } from "@/lib/session"

// Admin only: is this the recovery code? Changes nothing. Used by the pop-ups that ask for it before showing an admin edit or the lockdown steps.
// Wrong guesses are counted and limited, same as everywhere else the code is accepted.
export async function POST(request: Request) {
  const g = await guard(true)
  if ("res" in g) return g.res
  const b = await request.json().catch(() => null)
  const db = await readDB("throttle")
  const r = tryRecoveryCode(db, g.user.id, clientIp(request), b?.code)
  await writeDB(db) // saves the wrong-guess count (or clears it after a right code)
  if (r === "ok") return NextResponse.json({ ok: true })
  return fail(r === "locked" ? "Too many wrong recovery codes. Wait 15 minutes and try again." : `That recovery code isn't right. ${RECOVERY_HINT}`, r === "locked" ? 429 : 403)
}
