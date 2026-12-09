import { NextResponse } from "next/server"
import { attendanceCheckDue, evaluateAttendanceAlerts } from "@/lib/attendanceAlerts"
import { readDB, writeDB } from "@/lib/db"
import { readSheet, resolveSheetUrl } from "@/lib/serviceSheet"
import { notify, syncSheetNotice } from "@/lib/notify"
import { fail, guard, permsFor, todayET } from "@/lib/session"
import { pickTargets } from "@/lib/targets"

type Section = { id: string; label: string; count: number; href: string }

// The notifications dropdown. Everyone gets their own "something changed" lines.
// Admins also get counts of what is waiting for them; Senior Leads get the counts for what they can review.
export async function GET(request: Request) {
  const g = await guard()
  if ("res" in g) return g.res
  const me = g.user.id
  const isAdmin = g.user.role === "Admin"
  const perms = await permsFor(g.user)
  const db = await readDB("service", "notifications")
  const sections: Section[] = []
  // "Other": messages the admin sent (everyone) and, for the admin, low attendance alerts from the end of a semester.
  let other: { id: string; at: string; text: string; read: boolean; href?: string }[] = []

  if (isAdmin) {
    const ref = await readDB("accounts", "schedule")
    // ?check=1 is sent when the admin opens the app or the dropdown (not on the routine refresh, so clearing a notice doesn't bring it straight back):
    // the spreadsheet is tested, the one "spreadsheet problem" notice is added/updated/removed, and the end-of-semester attendance check runs if one is due.
    if (new URL(request.url).searchParams.get("check") === "1") {
      const sheet = await readSheet(resolveSheetUrl(db.service.sheetUrl), ref.accounts) // cached for 15 s, shared with the other pages
      let changed = syncSheetNotice(db.notifications, me, sheet.connected ? "" : sheet.message)
      if (attendanceCheckDue(db.service, ref.schedule, todayET()) && evaluateAttendanceAlerts(db.service, ref.accounts, ref.schedule, sheet.connected ? sheet : null, todayET())) changed = true
      if (changed) await writeDB(db)
    }
    const reports = (await readDB("reports")).reports.filter((r) => r.status === "new").length
    sections.push(
      { id: "reports", label: "Reports", count: reports, href: "/dashboard/reports" },
      { id: "proposals", label: "Senior Lead hours edit requests", count: db.service.proposals.filter((p) => p.status === "pending").length, href: "/dashboard/service-hours?tab=proposals" },
      { id: "hours", label: "Volunteer hours requests", count: db.service.requests.filter((r) => r.status === "pending").length, href: "/dashboard/service-hours?tab=requests" },
      { id: "attendance", label: "Attendance requests", count: db.service.attRequests.filter((r) => r.status === "pending").length, href: "/dashboard/attendance-tracker?tab=requests" },
    )
    other = db.notifications.filter((n) => n.userId === me && n.kind === "sheet").map((n) => ({ id: n.id, at: n.at, read: false, text: n.text, href: "/dashboard/settings" }))
    other.push(...db.service.attAlerts.filter((a) => !a.dismissed).sort((a, b) => (a.at < b.at ? 1 : -1)).map((a) => ({
      id: a.id, at: a.at, read: false, href: "/dashboard/attendance-tracker?tab=low",
      text: `Low attendance: ${ref.accounts.find((x) => x.id === a.userId)?.name ?? "Someone"} finished ${a.semesterLabel} at ${a.percent}% (below ${a.below}%).`,
    })))
  } else {
    // A lead can't review their own requests, so those aren't counted for them.
    if (perms.includes("manageHours")) sections.push({ id: "hours", label: "Volunteer hours requests", count: db.service.requests.filter((r) => r.status === "pending" && r.userId !== me).length, href: "/dashboard/service-hours?tab=requests" })
    if (perms.includes("manageAttendance")) sections.push({ id: "attendance", label: "Attendance requests", count: db.service.attRequests.filter((r) => r.status === "pending" && r.userId !== me).length, href: "/dashboard/attendance-tracker?tab=requests" })
  }

  // Admins see what is waiting for them (no personal updates list). Everyone else gets "Account updates" and Other (admin messages).
  const mine = db.notifications.filter((n) => n.userId === me && n.kind !== "sheet").sort((a, b) => (a.at < b.at ? 1 : -1))
  const updates = mine.filter((n) => n.kind !== "message")
  if (!isAdmin) other = mine.filter((n) => n.kind === "message").map(({ id, at, text, read }) => ({ id, at, text, read }))
  const unread = isAdmin ? 0 : mine.filter((n) => !n.read).length
  return NextResponse.json({
    sections,
    showUpdates: !isAdmin,
    canSend: isAdmin,
    items: updates.slice(0, 30).map(({ id, at, text, read }) => ({ id, at, text, read })),
    other: other.slice(0, 30),
    unread,
    total: unread + sections.reduce((t, s) => t + s.count, 0) + (isAdmin ? other.length : 0),
  })
}

// Mark one line read ({ action: "read", id }), all of them ({ action: "readAll" }), or clear yours ({ action: "clear" }).
export async function POST(request: Request) {
  const g = await guard()
  if ("res" in g) return g.res
  const b = await request.json().catch(() => null)
  const db = await readDB("notifications", "accounts", "service")
  const mine = db.notifications.filter((n) => n.userId === g.user.id)
  const isAdmin = g.user.role === "Admin"
  if (b?.action === "send") {
    // Admin: write a message to everyone, some roles, or some people. It shows up under Other in their notifications.
    if (g.user.role !== "Admin") return fail("Admins only.", 403)
    const message = typeof b.message === "string" ? b.message.trim().slice(0, 500) : ""
    if (!message) return fail("Write a message first.")
    const ids = pickTargets(b.target, db.accounts)
    if (ids.length === 0) return fail("Choose who should get it.")
    for (const id of ids) notify(db.notifications, id, message, "message")
    await writeDB(db)
    return NextResponse.json({ ok: true, sent: ids.length })
  }
  if (b?.action === "read") { const n = mine.find((x) => x.id === b.id); if (n) n.read = true }
  else if (b?.action === "readAll") mine.forEach((n) => { n.read = true })
  else if (b?.action === "dismiss") {
    // Clicking a notification clears it. (For the admin, the low attendance alerts are the ones that can be cleared.)
    const alert = isAdmin ? db.service.attAlerts.find((a) => a.id === b.id) : undefined
    if (alert) alert.dismissed = true
    else db.notifications = db.notifications.filter((n) => !(n.userId === g.user.id && n.id === b.id))
  } else if (b?.action === "clear") {
    // Clear all (or just one section: "updates" or "other"). Works for everyone, admin included: the admin's spreadsheet problem and
    // low attendance alerts go too. (Things waiting for you, like requests and reports, aren't notifications and stay until handled.)
    const section = b.section === "updates" || b.section === "other" ? b.section : "all"
    const inUpdates = (n: { kind?: string }) => n.kind !== "message" && n.kind !== "sheet"
    db.notifications = db.notifications.filter((n) => {
      if (n.userId !== g.user.id) return true
      return section === "all" ? false : section === "updates" ? !inUpdates(n) : inUpdates(n)
    })
    if (isAdmin && section !== "updates") for (const a of db.service.attAlerts) a.dismissed = true
  } else return fail("Bad request.")
  await writeDB(db)
  return NextResponse.json({ ok: true })
}
