import { NextResponse } from "next/server"
import { readDB, writeDB } from "@/lib/db"
import { fail, guard, permsFor } from "@/lib/session"

type Section = { id: string; label: string; count: number; href: string }

// The notifications dropdown. Everyone gets their own "something changed" lines.
// Admins also get counts of what is waiting for them; Senior Leads get the counts for what they can review.
export async function GET() {
  const g = await guard()
  if ("res" in g) return g.res
  const me = g.user.id
  const isAdmin = g.user.role === "Admin"
  const perms = await permsFor(g.user)
  const db = await readDB("service", "notifications")
  const sections: Section[] = []

  if (isAdmin) {
    const reports = (await readDB("reports")).reports.filter((r) => r.status === "new").length
    sections.push(
      { id: "reports", label: "Reports", count: reports, href: "/dashboard/reports" },
      { id: "proposals", label: "Senior Lead hours edit requests", count: db.service.proposals.filter((p) => p.status === "pending").length, href: "/dashboard/service-hours?tab=proposals" },
      { id: "hours", label: "Volunteer hours requests", count: db.service.requests.filter((r) => r.status === "pending").length, href: "/dashboard/service-hours?tab=requests" },
      { id: "attendance", label: "Attendance requests", count: db.service.attRequests.filter((r) => r.status === "pending").length, href: "/dashboard/attendance-tracker?tab=requests" },
    )
  } else {
    // A lead can't review their own requests, so those aren't counted for them.
    if (perms.includes("manageHours")) sections.push({ id: "hours", label: "Volunteer hours requests", count: db.service.requests.filter((r) => r.status === "pending" && r.userId !== me).length, href: "/dashboard/service-hours?tab=requests" })
    if (perms.includes("manageAttendance")) sections.push({ id: "attendance", label: "Attendance requests", count: db.service.attRequests.filter((r) => r.status === "pending" && r.userId !== me).length, href: "/dashboard/attendance-tracker?tab=requests" })
  }

  // Admins only see what is waiting for them (no personal updates list). Everyone else gets "Account updates".
  const mine = isAdmin ? [] : db.notifications.filter((n) => n.userId === me).sort((a, b) => (a.at < b.at ? 1 : -1))
  const unread = mine.filter((n) => !n.read).length
  return NextResponse.json({
    sections,
    showUpdates: !isAdmin,
    items: mine.slice(0, 30).map(({ id, at, text, read }) => ({ id, at, text, read })),
    unread,
    total: unread + sections.reduce((t, s) => t + s.count, 0),
  })
}

// Mark one line read ({ action: "read", id }), all of them ({ action: "readAll" }), or clear yours ({ action: "clear" }).
export async function POST(request: Request) {
  const g = await guard()
  if ("res" in g) return g.res
  const b = await request.json().catch(() => null)
  const db = await readDB("notifications")
  const mine = db.notifications.filter((n) => n.userId === g.user.id)
  if (b?.action === "read") { const n = mine.find((x) => x.id === b.id); if (n) n.read = true }
  else if (b?.action === "readAll") mine.forEach((n) => { n.read = true })
  else if (b?.action === "clear") db.notifications = db.notifications.filter((n) => n.userId !== g.user.id)
  else return fail("Bad request.")
  await writeDB(db)
  return NextResponse.json({ ok: true })
}
