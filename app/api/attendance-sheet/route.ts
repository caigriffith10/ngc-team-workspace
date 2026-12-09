import { NextResponse } from "next/server"
import { readDB } from "@/lib/db"
import { resolveSheetUrl } from "@/lib/serviceSheet"
import { toCsvUrl } from "@/lib/links"
import { parseCsv } from "@/lib/csv"
import { isSheetUrl } from "@/lib/links"
import { guardPerm } from "@/lib/session"

// Admins and Senior Leads: read Instructor Attendance from the Google spreadsheet.
// The link is set by an admin in Settings (falls back to ATTENDANCE_SHEET_URL in .env.local or lib/contact.ts).
export async function GET() {
  const g = await guardPerm("viewAttendance")
  if ("res" in g) return g.res
  const msg = (m: string) => (g.user.role === "Admin" ? m : "") // spreadsheet problems are shown to the admin only
  const url = resolveSheetUrl((await readDB("service")).service.sheetUrl) // the link an admin pasted in Settings wins
  const base = { sourceUrl: url, fetchedAt: new Date().toISOString() }
  if (!url) return NextResponse.json({ ...base, connected: false, message: msg("The attendance spreadsheet isn't connected yet.") })
  if (!isSheetUrl(url)) return NextResponse.json({ ...base, connected: false, message: msg("The attendance spreadsheet link must be a https://docs.google.com/spreadsheets/... link.") })
  try {
    const res = await fetch(toCsvUrl(url), { signal: AbortSignal.timeout(8000), cache: "no-store" })
    const text = await res.text()
    const looksLikeHtml = /^\s*<(!doctype|html)/i.test(text)
    if (!res.ok || looksLikeHtml || !text.trim()) {
      return NextResponse.json({ ...base, connected: false, message: msg("That link isn't a shared spreadsheet yet. In Google Sheets, set Share to Anyone with the link (Viewer).") })
    }
    const rows = parseCsv(text).slice(0, 2001).map((r) => r.slice(0, 60).map((c) => c.slice(0, 500)))
    return NextResponse.json({ ...base, connected: true, header: rows[0] ?? [], rows: rows.slice(1) })
  } catch {
    return NextResponse.json({ ...base, connected: false, message: msg("Couldn't reach the spreadsheet. Check your internet connection and the link.") })
  }
}
