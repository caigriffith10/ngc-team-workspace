import { ATTENDANCE_SHEET_URL } from "./contact"
import { isServiceUrl, toCsvUrl } from "./links"
import { parseSheet, textToRows } from "./sheetFormat"
import type { Account, SheetAtt, SheetSession } from "./types"

/** The link in use: the one an admin pasted in Settings, else ATTENDANCE_SHEET_URL (.env.local), else the one in lib/contact.ts. */
export const resolveSheetUrl = (saved: string) => (saved || process.env.ATTENDANCE_SHEET_URL || ATTENDANCE_SHEET_URL).trim()

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "")

export type SheetResult =
  | { connected: true; sessions: SheetSession[]; attendance: SheetAtt[]; fetchedAt: string }
  | { connected: false; message: string; fetchedAt: string }

let cache: { url: string; at: number; text: string } | null = null

/** Reads the spreadsheet (or Apps Script link) and matches each row to an account by email, then by name. */
export async function readSheet(url: string, accounts: Account[]): Promise<SheetResult> {
  const fetchedAt = new Date().toISOString()
  if (!url) return { connected: false, message: "The spreadsheet isn't connected yet. An admin can paste the link in Settings.", fetchedAt }
  if (!isServiceUrl(url)) return { connected: false, message: "The link must be a Google Sheets (docs.google.com) or Google Apps Script (script.google.com) link.", fetchedAt }
  try {
    let text: string
    if (cache && cache.url === url && Date.now() - cache.at < 15_000) text = cache.text // a few people loading at once share one fetch
    else {
      const res = await fetch(toCsvUrl(url), { signal: AbortSignal.timeout(8000), cache: "no-store" })
      text = await res.text()
      if (!res.ok || /^\s*<(!doctype|html)/i.test(text) || !text.trim()) {
        return { connected: false, message: "That link isn't readable yet. In Google Sheets set Share to Anyone with the link (Viewer); for a script, deploy it as a web app that anyone can open.", fetchedAt }
      }
      cache = { url, at: Date.now(), text }
    }
    const parsed = parseSheet(textToRows(text).slice(0, 20001).map((r) => r.slice(0, 80).map((c) => String(c).slice(0, 500))))

    const people = accounts.filter((a) => a.role !== "Admin")
    const byEmail = new Map(people.filter((a) => a.email).map((a) => [norm(a.email), a.id]))
    const byName = new Map(people.map((a) => [norm(a.name), a.id]))
    const match = (name: string, email: string) => (email && byEmail.get(norm(email))) || byName.get(norm(name)) || null

    const sessions: SheetSession[] = parsed.sessions.map((s) => {
      const userId = match(s.name, s.email)
      return { key: `${userId ?? "x:" + norm(s.name)}|${s.date}|${s.signIn}`, userId, name: s.name || s.email, date: s.date, signIn: s.signIn, signOut: s.signOut }
    })
    const attendance: SheetAtt[] = parsed.attendance.map((a) => ({ userId: match(a.name, a.email), name: a.name || a.email, date: a.date, status: a.status }))
    return { connected: true, sessions, attendance, fetchedAt }
  } catch {
    return { connected: false, message: "Couldn't reach the spreadsheet. Check your internet connection and the link.", fetchedAt }
  }
}
