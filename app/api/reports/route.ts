import { NextResponse } from "next/server"
import { readDB, writeDB } from "@/lib/db"
import { nowET, toMin } from "@/lib/service"
import { fail, guard, todayET } from "@/lib/session"
import { MAX_REPORT_BYTES, MAX_REPORT_FILES, REPORT_FREQUENCIES, REPORT_KINDS, Report, ReportFile, ReportKind, ReportSummary, uid } from "@/lib/types"
import { parseDataUrl } from "@/lib/validate"

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "")
const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^\d{2}:\d{2}$/

// Admins only: every report with everything the sender wrote (file contents are fetched one at a time).
export async function GET() {
  const g = await guard(true)
  if ("res" in g) return g.res
  const list: ReportSummary[] = (await readDB("reports")).reports
    .map(({ files, ...r }) => ({ ...r, files: files.map(({ data: _d, ...f }) => f) }))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  return NextResponse.json(list)
}

// Admins only: permanently delete every dismissed report (Important and New ones are never touched).
export async function DELETE() {
  const g = await guard(true)
  if ("res" in g) return g.res
  const db = await readDB("reports")
  const before = db.reports.length
  db.reports = db.reports.filter((r) => r.status !== "dismissed")
  await writeDB(db)
  return NextResponse.json({ removed: before - db.reports.length })
}

// Anyone signed in except admins: send a report. The answer is just { ok: true }; there is no id and no way to read it back.
export async function POST(request: Request) {
  const g = await guard()
  if ("res" in g) return g.res
  if (g.user.role === "Admin") return fail("Admins can view reports but can't submit them.", 403)
  const b = await request.json().catch(() => null)
  if (!b || typeof b !== "object") return fail("Bad request.")

  const kind = REPORT_KINDS.find((k) => k.id === b.kind)?.id as ReportKind | undefined
  if (!kind) return fail("Choose what kind of report this is.")
  const summary = text(b.summary, 120)
  const description = text(b.description, 4000)
  const where = text(b.where, 200)
  const involved = text(b.involved, 300)
  const incidentDate = text(b.incidentDate, 10)
  const incidentTime = text(b.incidentTime, 5)
  if (!summary) return fail("Add a short title.")
  if (!DATE.test(incidentDate) || Number.isNaN(Date.parse(incidentDate)) || incidentDate > todayET()) return fail("Pick the day it happened (today or earlier).")
  if (!TIME.test(incidentTime) || (toMin(incidentTime) ?? 9999) >= 1440) return fail("Enter the time it happened (an estimate is fine).")
  if (incidentDate === todayET() && (toMin(incidentTime) as number) > nowET().minutes) return fail("That time hasn't happened yet. Enter the time it happened.")
  if (!description) return fail("Describe what happened.")
  if (kind !== "other" && !where) return fail(kind === "app" ? "Say which page or feature it happened on." : "Say where it happened (building or class).")
  if ((kind === "student" || kind === "instructor") && !involved) return fail(kind === "student" ? "Say which student(s) are involved." : "Say which instructor(s) this is about.")
  if ((kind === "instructor" || kind === "other") && b.ngcRelated !== true) return fail("Confirm the concern is NextGen Coders related and not an outside concern.")
  if (b.confirmed !== true) return fail("Please confirm the report is accurate to the best of your knowledge.")

  // App issues: how often it happens. "Other" needs a description, stored as "Other: ...".
  let frequency = ""
  if (kind === "app") {
    if (b.frequency === "Other") {
      const o = text(b.frequencyOther, 200)
      if (!o) return fail("Describe how often it happens.")
      frequency = `Other: ${o}`
    } else frequency = REPORT_FREQUENCIES.find((f) => f === b.frequency && f !== "Other") ?? ""
  }

  const rawFiles: unknown[] = Array.isArray(b.files) ? b.files : []
  if (rawFiles.length > MAX_REPORT_FILES) return fail(`Attach at most ${MAX_REPORT_FILES} files.`)
  const files: ReportFile[] = []
  let total = 0
  for (const f of rawFiles as { name?: unknown; data?: unknown }[]) {
    const info = parseDataUrl(f?.data)
    if (!info) return fail("One of the attachments isn't an allowed file (use images, PDF, Word, PowerPoint, Excel, text, CSV or ZIP, up to 3 MB).")
    total += info.size
    files.push({ id: uid(), name: text(f?.name, 200) || "attachment", mime: info.mime, size: info.size, data: f.data as string })
  }
  if (total > MAX_REPORT_BYTES) return fail("The attachments are too large together (3 MB total). Remove one or use smaller photos.")

  const db = await readDB("reports")
  const dayAgo = Date.now() - 86_400_000
  if (db.reports.filter((r) => r.reporterId === g.user.id && Date.parse(r.createdAt) > dayAgo).length >= 10) return fail("You've sent several reports today. Please wait a while before sending more.", 429)

  const report: Report = {
    id: uid(), kind, createdAt: new Date().toISOString(),
    reporterId: g.user.id, reporterName: g.user.name, reporterUsername: g.user.username, reporterRole: g.user.role, reporterEmail: g.user.email,
    urgency: b.urgency === "urgent" ? "urgent" : "normal",
    summary, incidentDate, incidentTime, where, involved, description,
    // "Anyone else who saw it" and "already done" are for people-related reports; app bugs get a device and a frequency instead.
    witnesses: kind === "app" ? "" : text(b.witnesses, 300), actionsTaken: kind === "app" ? "" : text(b.actionsTaken, 1000),
    device: kind === "app" ? text(b.device, 200) : "", frequency, ngcRelated: kind === "instructor" || kind === "other",
    files, status: "new", statusAt: null, statusByName: "",
  }
  db.reports.push(report)
  await writeDB(db)
  return NextResponse.json({ ok: true })
}
