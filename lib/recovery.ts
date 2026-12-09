import { scryptSync, timingSafeEqual } from "node:crypto"
import { RECOVERY_HASH, RECOVERY_SALT } from "./recoveryCode"

/** Is this the recovery code? (Compared as a salted scrypt hash, in constant time.) */
export function checkRecoveryCode(code: unknown): boolean {
  if (typeof code !== "string" || !code || code.length > 100) return false
  const got = scryptSync(code.trim(), RECOVERY_SALT, 32)
  const want = Buffer.from(RECOVERY_HASH, "hex")
  return got.length === want.length && timingSafeEqual(got, want)
}

type Throttle = Record<string, { count: number; resetAt: number }>
const WINDOW_MS = 15 * 60_000
const LIMIT_USER = 5   // wrong codes per account per 15 minutes
const LIMIT_IP = 10    // wrong codes per network address per 15 minutes

/**
 * Checks a recovery code with a limit on wrong guesses (the counters live in db.throttle, like login attempts).
 * The caller must writeDB(db) afterwards so a wrong guess is counted. Returns "ok", "bad" or "locked" (too many guesses).
 */
export function tryRecoveryCode(db: { throttle: Throttle }, userId: string, ip: string, code: unknown): "ok" | "bad" | "locked" {
  const now = Date.now()
  const kUser = `recovery:${userId}`, kIp = `recoveryip:${ip}`
  const live = (k: string) => { const e = db.throttle[k]; return e && e.resetAt > now ? e : null }
  if ((live(kUser)?.count ?? 0) >= LIMIT_USER || (live(kIp)?.count ?? 0) >= LIMIT_IP) return "locked"
  if (checkRecoveryCode(code)) { delete db.throttle[kUser]; delete db.throttle[kIp]; return "ok" }
  for (const k of [kUser, kIp]) db.throttle[k] = { count: (live(k)?.count ?? 0) + 1, resetAt: live(k)?.resetAt ?? now + WINDOW_MS }
  return "bad"
}

export const clientIp = (request: Request) => (request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown").slice(0, 64)

export const RECOVERY_HINT = "Consult the app developer for the recovery code."
