import { NextResponse } from "next/server"
import { readDB, writeDB } from "@/lib/db"
import { SESSION_MINUTES } from "@/lib/service"
import { applySignOuts, readSignOuts } from "@/lib/signouts"
import { fail, guard, todayET } from "@/lib/session"
import { uid } from "@/lib/types"

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "")

// Check-ins, absences and hour adjustments. Admins get everyone; a volunteer gets only their own.
export async function GET() {
  const g = await guard()
  if ("res" in g) return g.res
  const isAdmin = g.user.role === "Admin"
  const signOuts = await readSignOuts() // fetched before reading, so the save below starts from fresh data
  const db = await readDB("accounts", "schedule", "service")
  if (applySignOuts(db.service.checkins, db.accounts, signOuts ?? [])) await writeDB(db)
  const mine = <T extends { userId: string }>(rows: T[]) => (isAdmin ? rows : rows.filter((r) => r.userId === g.user.id))
  // Hours of deleted accounts are history: admins still see them.
  const known = new Set(db.accounts.map((a) => a.id))
  const gone = isAdmin ? [...new Map([...db.service.checkins.filter((c) => !c.removed), ...db.service.entries].filter((r) => !known.has(r.userId)).map((r) => [r.userId, { id: r.userId, name: `${r.name ?? "Unknown"} (deleted account)` }])).values()] : []
  return NextResponse.json({
    gone, isAdmin, meId: g.user.id, today: todayET(), schedule: db.schedule,
    people: db.accounts.filter((a) => a.role !== "Admin" && (isAdmin || a.id === g.user.id)).map((a) => ({ id: a.id, name: a.name })),
    checkins: mine(db.service.checkins.filter((c) => !c.removed)), absences: mine(db.service.absences),
    entries: mine(db.service.entries).map((e) => (isAdmin ? e : { ...e, byName: "" })),
  })
}

export async function POST(request: Request) {
  const g = await guard()
  if ("res" in g) return g.res
  const b = await request.json().catch(() => null)
  if (!b) return fail("Bad request.")
  const isAdmin = g.user.role === "Admin"
  const db = await readDB("accounts", "schedule", "service")
  const svc = db.service
  const now = new Date().toISOString()
  const today = todayET()
  const classOn = db.schedule.find((d) => d.date === b.date && !d.cancelled)
  const volunteer = (id: unknown) => db.accounts.some((a) => a.id === id && a.role !== "Admin")

  if (b.action === "absence") {
    if (isAdmin) return fail("Admins don't send absences.")
    const reason = text(b.reason, 500)
    if (!classOn || classOn.date < today) return fail("Pick an upcoming class.")
    if (!reason) return fail("Say why you'll be away.")
    const id = `${g.user.id}|${classOn.date}`
    svc.absences = svc.absences.filter((a) => a.id !== id)
    svc.absences.push({ id, userId: g.user.id, date: classOn.date, reason, status: "pending", createdAt: now })
  } else if (b.action === "cancel-absence") {
    const before = svc.absences.length
    svc.absences = svc.absences.filter((a) => !(a.id === b.id && a.userId === g.user.id && a.status === "pending"))
    if (svc.absences.length === before) return fail("Only your own waiting absences can be cancelled.")
  } else if (!isAdmin) {
    return fail("Admins only.", 403)
  } else if (b.action === "checkin") {
    if (!volunteer(b.userId)) return fail("Pick a volunteer.")
    const id = `${b.userId}|${b.date}`
    if (b.present === true) {
      if (!classOn || classOn.date > today) return fail("You can only check people in for a class that has started.")
      svc.checkins = svc.checkins.filter((c) => !(c.id === id && c.removed))
      if (!svc.checkins.some((c) => c.id === id)) svc.checkins.push({ id, userId: b.userId, date: classOn.date, minutes: SESSION_MINUTES, byName: g.user.name, at: now })
    } else for (const c of svc.checkins) if (c.id === id) c.removed = true
  } else if (b.action === "decide-absence") {
    const a = svc.absences.find((x) => x.id === b.id)
    if (!a || (b.status !== "approved" && b.status !== "denied")) return fail("That absence no longer exists.")
    a.status = b.status
  } else if (b.action === "adjust") {
    const minutes = Math.round(Number(b.hours) * 60)
    if (!volunteer(b.userId)) return fail("Pick a volunteer.")
    if (typeof b.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) return fail("Pick a date.")
    if (!Number.isFinite(minutes) || minutes === 0 || Math.abs(minutes) > 60_000) return fail("Enter the hours to add (or a minus number to subtract).")
    svc.entries.push({ id: uid(), userId: b.userId, date: b.date, minutes, note: text(b.note, 500), byName: g.user.name, createdAt: now })
  } else if (b.action === "delete-entry") {
    svc.entries = svc.entries.filter((e) => e.id !== b.id)
  } else return fail("Unknown action.")

  await writeDB(db)
  return NextResponse.json({ ok: true })
}
