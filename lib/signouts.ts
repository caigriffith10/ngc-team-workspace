import type { Checkin, ScheduleDay } from "./types"
import { nameKey, usernameKey } from "./username"

export type SignOut = { date: string; name: string; username?: string; hours: number; signOut: string; grade?: string; role?: string; timeIn?: string }

/** Gives each volunteer the hours listed in the sheet's "Hours Log" tab. Returns true if anything changed. */
export function applySignOuts(checkins: Checkin[], accounts: { id: string; name: string; sheetName?: string; username?: string }[], rows: SignOut[]): boolean {
  let changed = false
  const owner = new Map<string, string>() // who each row went to, so a corrected username takes the hours back from the wrong person
  for (const r of rows) {
    const from = nameKey(r.name)
    // The username from the sheet's "App Users" tab wins; without one (or with a stale one) the name decides.
    const user = r.username ? accounts.filter((a) => usernameKey(a.username ?? "") === usernameKey(r.username!)) : []
    const same = user.length === 1 ? user : accounts.filter((a) => nameKey(a.sheetName || a.name) === from)
    if (same.length !== 1 || !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || !Number.isFinite(r.hours)) continue
    owner.set(`${r.date}|${from}`, same[0].id)
    const id = `${same[0].id}|${r.date}`
    const minutes = Math.max(0, Math.min(24 * 60, Math.round(r.hours * 60)))
    const signOut = /^\d{1,2}:\d{2}/.test(r.signOut) ? r.signOut : undefined
    const c = checkins.find((x) => x.id === id)
    const timeIn = /^\d{1,2}:\d{2}/.test(r.timeIn ?? "") ? r.timeIn : undefined
    if (!c) checkins.push({ id, userId: same[0].id, date: r.date, minutes, timeIn, signOut, from, byName: "Spreadsheet", at: new Date().toISOString() })
    else if (c.removed || (c.minutes === minutes && c.signOut === signOut && c.timeIn === timeIn && (c.byName !== "Spreadsheet" || c.from === from))) continue // unticked by an admin, or already right
    else { c.minutes = minutes; c.signOut = signOut; c.timeIn = timeIn; if (c.byName === "Spreadsheet") c.from = from }
    changed = true
  }
  // A row deleted from the sheet takes its hours back. Only on days the sheet still lists, so an emptied or rebuilt tab wipes nothing.
  // shortcut: deleting every row of a day keeps those hours, an admin removes them on Service Hours.
  const listed = new Set(rows.map((r) => r.date))
  const still = new Set(rows.map((r) => `${r.date}|${nameKey(r.name)}`))
  for (let i = checkins.length - 1; i >= 0; i--) {
    const c = checkins[i]
    if (c.byName !== "Spreadsheet" || c.removed || !c.from || !listed.has(c.date)) continue
    const now = owner.get(`${c.date}|${c.from}`)
    if (still.has(`${c.date}|${c.from}`) && (!now || now === c.userId)) continue
    checkins.splice(i, 1)
    changed = true
  }
  return changed
}

/** The sheet goes on using the old name after a rename, so remember it (only if the sheet knew them by it). */
export function renameAccount(a: { id: string; name: string; sheetName?: string }, name: string, checkins: Checkin[], roster: string[]) {
  const knew = checkins.some((c) => c.userId === a.id && c.byName === "Spreadsheet") || roster.some((n) => nameKey(n) === nameKey(a.name))
  if (!a.sheetName && knew && nameKey(name) !== nameKey(a.name)) a.sheetName = a.name
  a.name = name
}

/** True when someone the sheet doesn't know would take a name it does know, and with it that person's hours. */
export const claimsSheetName = (from: string, to: string, roster: string[]) => {
  const on = (name: string) => roster.some((n) => nameKey(n) === nameKey(name))
  return !on(from) && on(to)
}

/** Lists the sheet script serves ({ dates, bad } or { names }). Null when not connected or the read failed. */
export async function readSheetLists(what: "schedule" | "names"): Promise<{ dates?: string[]; bad?: string[]; names?: string[] } | null> {
  const url = process.env.VOLUNTEER_SHEET_URL ?? ""
  if (!url.startsWith("https://script.google.com/")) return null
  try {
    const target = new URL(url)
    target.searchParams.set("what", what)
    const body = (await (await fetch(target, { signal: AbortSignal.timeout(8000), cache: "no-store" })).json()) as Record<string, unknown>
    const lists = Object.entries(body).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, (v as unknown[]).filter((x) => typeof x === "string")])
    return lists.length ? Object.fromEntries(lists) : null // a wrong key answers with just an error
  } catch {
    return null
  }
}

/** What importing the sheet's dates would change: new upcoming days, and imported ones no longer listed. */
export function planImport(days: ScheduleDay[], sheet: string[], bad: string[], today: string) {
  const have = new Set(days.map((d) => d.date))
  const add = [...new Set(sheet)].filter((d) => d >= today && !have.has(d)).sort()
  // An empty column or a mistyped date removes nothing; past and hand-added days are never removed.
  const gone = sheet.length && !bad.length ? days.filter((d) => d.fromSheet && d.date >= today && !sheet.includes(d.date)) : []
  return { add, gone }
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
