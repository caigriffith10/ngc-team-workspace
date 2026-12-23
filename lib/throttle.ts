import { DB, writeDB } from "./db"

export type Rule = { key: string; max: number; windowMs: number }
const MAX_ENTRIES = 2000

/**
 * Records one try BEFORE it is checked, so many tries sent at the same moment can't all slip under the limit.
 * Returns false when over a limit. Fixed time windows: each window has its own counter.
 */
export async function countAttempt(db: Pick<DB, "throttle">, rules: Rule[]): Promise<boolean> {
  const now = Date.now()
  const slots = rules.map((r) => {
    const n = Math.floor(now / r.windowMs)
    return { k: `${r.key}@${n}`, max: r.max, resetAt: (n + 1) * r.windowMs }
  })
  if (slots.some((s) => (db.throttle[s.k]?.count ?? 0) >= s.max)) return false
  for (const s of slots) db.throttle[s.k] = { count: (db.throttle[s.k]?.count ?? 0) + 1, resetAt: s.resetAt }
  for (const k of Object.keys(db.throttle)) if (db.throttle[k].resetAt <= now) delete db.throttle[k]
  const keys = Object.keys(db.throttle)
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES))) delete db.throttle[k]
  await writeDB(db) // db.throttle now also holds tries counted by other requests meanwhile
  return slots.every((s) => (db.throttle[s.k]?.count ?? 0) <= s.max)
}

/** A right password or code clears the counters. */
export async function forgetAttempts(db: Pick<DB, "throttle">, rules: Rule[]) {
  for (const k of Object.keys(db.throttle)) if (rules.some((r) => k.startsWith(`${r.key}@`))) delete db.throttle[k]
  await writeDB(db)
}
