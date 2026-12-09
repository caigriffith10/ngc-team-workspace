import { NextResponse } from "next/server"
import { readDB, writeDB } from "@/lib/db"
import { syncSheetNotice } from "@/lib/notify"
import { isServiceUrl } from "@/lib/links"
import { readSheet, resolveSheetUrl } from "@/lib/serviceSheet"
import { fail, guard } from "@/lib/session"

async function status(db: Awaited<ReturnType<typeof readDB<"accounts" | "service">>>) {
  const url = resolveSheetUrl(db.service.sheetUrl)
  const sheet = await readSheet(url, db.accounts)
  return {
    sheetUrl: db.service.sheetUrl,
    inUse: url,
    connected: sheet.connected,
    message: sheet.connected ? "" : sheet.message,
    sessionCount: sheet.connected ? sheet.sessions.length : 0,
    attendanceCount: sheet.connected ? sheet.attendance.length : 0,
    unmatched: sheet.connected ? [...new Set([...sheet.sessions, ...sheet.attendance].filter((r) => !r.userId).map((r) => r.name))].slice(0, 50) : [],
  }
}

// Admin: the spreadsheet link that feeds Service Hours and the Attendance Tracker.
export async function GET() {
  const g = await guard(true)
  if ("res" in g) return g.res
  return NextResponse.json(await status(await readDB("accounts", "service")))
}

export async function PUT(request: Request) {
  const g = await guard(true)
  if ("res" in g) return g.res
  const body = await request.json().catch(() => null)
  if (typeof body?.sheetUrl !== "string") return fail("Bad request.")
  const url = body.sheetUrl.trim().slice(0, 2000)
  if (url && !isServiceUrl(url)) return fail("Paste a Google Sheets (docs.google.com) or Google Apps Script (script.google.com) link.")
  const db = await readDB("accounts", "service", "notifications")
  db.service.sheetUrl = url
  const result = await status(db)
  if (result.connected) syncSheetNotice(db.notifications, g.user.id, "") // it works now: the "spreadsheet problem" notice goes away
  await writeDB(db)
  return NextResponse.json(result)
}
