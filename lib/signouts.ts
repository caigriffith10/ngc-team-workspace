import { SESSION_MINUTES } from "./service"
import type { Checkin } from "./types"
import { nameKey } from "./username"

/** Classes start at 9:00 AM: someone who leaves early gets the time from then until they signed out. */
export const CLASS_START = 9 * 60

export type SignOut = { date: string; name: string; signOut: string; grade?: string; role?: string; timeIn?: string }

/** Cuts check-ins short for early sign-outs. Returns true if anything changed. */
export function applySignOuts(checkins: Checkin[], accounts: { id: string; name: string }[], rows: SignOut[]): boolean {
  let changed = false
  for (const c of checkins) {
    if (c.minutes === 0 && !c.signOut) continue // older attendance-only records
    const name = accounts.find((a) => a.id === c.userId)?.name
    if (!name || accounts.filter((a) => nameKey(a.name) === nameKey(name)).length > 1) continue
    const times = rows.filter((r) => r.date === c.date && nameKey(r.name) === nameKey(name) && /^\d{1,2}:\d{2}$/.test(r.signOut)).map((r) => r.signOut.padStart(5, "0")).sort()
    const out = times[times.length - 1] // the last sign-out of the day
    if (!out) continue
    const [h, m] = out.split(":").map(Number)
    const minutes = Math.max(0, Math.min(SESSION_MINUTES, h * 60 + m - CLASS_START))
    if (c.minutes !== minutes || c.signOut !== out) { c.minutes = minutes; c.signOut = out; changed = true }
  }
  return changed
}

let cache: { at: number; rows: SignOut[] } | null = null

/** Sign-outs from the volunteer Google Script (VOLUNTEER_SHEET_URL). Empty when not set up; null when the read failed. */
export async function readSignOuts(): Promise<SignOut[] | null> {
  const url = process.env.VOLUNTEER_SHEET_URL ?? ""
  if (!url) return []
  if (!url.startsWith("https://script.google.com/")) return null
  if (cache && Date.now() - cache.at < 30_000) return cache.rows
  try {
    const rows: unknown = await (await fetch(url, { signal: AbortSignal.timeout(8000), cache: "no-store" })).json()
    if (!Array.isArray(rows)) return null // a wrong key answers with an error object
    cache = { at: Date.now(), rows: rows as SignOut[] }
    return cache.rows
  } catch {
    return null
  }
}
