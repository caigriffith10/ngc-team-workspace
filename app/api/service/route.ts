import { NextResponse } from "next/server"
import { readDB, writeDB } from "@/lib/db"
import { notify } from "@/lib/notify"
import { evaluateAttendanceAlerts } from "@/lib/attendanceAlerts"
import { calcSession, clearReviewed, fmtDate, fmtHM, fmtHours, fmtTime, nowET, pruneReviewed, semesterLabelOf, semesterOf, toMin } from "@/lib/service"
import { readSheet, resolveSheetUrl } from "@/lib/serviceSheet"
import { fail, guard, permsFor, todayET } from "@/lib/session"
import { pickTargets } from "@/lib/targets"
import { Account, ServiceData, SheetSession, emptyService, uid } from "@/lib/types"

const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^\d{2}:\d{2}$/
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "")
const dateOk = (d: unknown): d is string => typeof d === "string" && DATE.test(d) && !Number.isNaN(Date.parse(d))

/** Edits to someone's service hours. Admins apply them; Senior Leads (manageHours) can only send them as hours edit requests.
 *  (Approving or denying a volunteer's own missing-hours request is not here: a lead may do that directly.) */
const HOUR_ACTIONS = new Set(["adjust-hours", "delete-entry", "override-session", "clear-override", "reopen-hours", "remove-request", "set-cutoff", "grant-hours"])
/** Actions that change attendance. Admins and roles with manageAttendance apply them at once. */
const ATT_ACTIONS = new Set(["set-attendance", "decide-attendance"])
/** The only fields a proposal keeps from the request body. */
const PAYLOAD_FIELDS = ["action", "userId", "date", "minutes", "note", "key", "void", "id", "decision", "adminNote", "time", "reason", "why", "adminDesc", "target", "hours"]

// Service hours + attendance tracker data.
// Admins and roles with a manage permission get everyone. Everyone else gets only their own rows, requests and notes.
export async function GET() {
  const g = await guard()
  if ("res" in g) return g.res
  const isAdmin = g.user.role === "Admin"
  const perms = await permsFor(g.user)
  const canManageAtt = isAdmin || perms.includes("manageAttendance")
  const canManageHours = isAdmin || perms.includes("manageHours")
  const seeAll = canManageAtt || canManageHours
  const db = await readDB("accounts", "schedule", "service")
  const sheet = await readSheet(resolveSheetUrl(db.service.sheetUrl), db.accounts)
  const svc = db.service
  const me = g.user.id
  // End-of-semester low attendance check (admin loads only; does nothing until a semester is over).
  const alertsChanged = isAdmin && evaluateAttendanceAlerts(svc, db.accounts, db.schedule, sheet.connected ? sheet : null, todayET())
  if (pruneReviewed(svc) || alertsChanged) await writeDB(db) // clears reviewed requests older than 100 days (see lib/service.ts)

  const people = db.accounts.filter((a) => a.role !== "Admin" && (seeAll || a.id === me)).map((a) => ({ id: a.id, name: a.name, role: a.role }))
  const keep = <T extends { userId: string | null }>(rows: T[]) => (seeAll ? rows : rows.filter((r) => r.userId === me))
  const filterRec = <T,>(o: Record<string, T>) => (seeAll ? o : Object.fromEntries(Object.entries(o).filter(([k]) => k.startsWith(me + "|"))))

  const service: ServiceData = {
    ...svc,
    sheetUrl: "", // only the Settings page needs the link
    entries: keep(svc.entries), requests: keep(svc.requests),
    notes: filterRec(svc.notes), overrides: filterRec(svc.overrides),
    attOverrides: keep(svc.attOverrides), attRequests: keep(svc.attRequests),
    // Admins see every proposal; a lead sees only their own; nobody else sees any.
    attSettings: isAdmin ? svc.attSettings : emptyService().attSettings, // alert settings and alerts are for the admin only
    attAlerts: isAdmin ? svc.attAlerts : [],
    attChecked: [],
    proposals: isAdmin ? svc.proposals : canManageHours ? svc.proposals.filter((p) => p.proposedBy === me && !p.leadCleared) : [],
  }
  // A volunteer sees what happened to their own records, never who made the change (it could be a Senior Lead acting on a request).
  // (copies, never the stored objects: the stored ones can be saved later in this same request)
  if (!seeAll) {
    service.entries = service.entries.map((e) => ({ ...e, byName: "" }))
    service.overrides = Object.fromEntries(Object.entries(service.overrides).map(([k, o]) => [k, { ...o, byName: "" }]))
    service.attOverrides = service.attOverrides.map((o) => ({ ...o, byName: "" }))
    service.requests = service.requests.map((r) => ({ ...r, decidedByName: "" }))
    service.attRequests = service.attRequests.map((r) => ({ ...r, decidedByName: "" }))
  }
  return NextResponse.json({
    isAdmin, canManageAtt, canManageHours, meId: me, now: nowET(), people,
    sheet: sheet.connected
      ? { connected: true, fetchedAt: sheet.fetchedAt }
      : { connected: false, message: isAdmin ? sheet.message : "", fetchedAt: sheet.fetchedAt }, // only the admin is told what is wrong with the spreadsheet
    sessions: sheet.connected ? keep(sheet.sessions) : [],
    attendance: sheet.connected ? keep(sheet.attendance) : [],
    schedule: db.schedule.map((d) => ({ date: d.date, title: d.title })),
    service,
  })
}

const grantTargets = pickTargets

type Ctx = { svc: ServiceData; accounts: Account[]; byName: string; now: string; notify: (userId: string, text: string) => void; sessions?: SheetSession[] }
const withNote = (n: unknown) => (typeof n === "string" && n.trim() ? ` Note: ${n.trim().slice(0, 200)}` : "")

/** Does the change an admin would make. Returns an error message, or null when it worked. */
function apply(b: Record<string, unknown>, c: Ctx): string | null {
  const { svc, accounts, byName, now, notify: tell } = c
  const personOk = (id: unknown) => typeof id === "string" && accounts.some((a) => a.id === id && a.role !== "Admin")
  switch (b.action) {
    case "adjust-hours": {
      const minutes = Math.round(Number(b.minutes))
      if (!personOk(b.userId)) return "Pick a volunteer."
      if (!dateOk(b.date)) return "Pick a date."
      if (!Number.isFinite(minutes) || minutes === 0 || Math.abs(minutes) > 1000 * 60) return "Enter how many hours to add or subtract."
      svc.entries.push({ id: uid(), userId: b.userId as string, date: b.date, minutes, note: text(b.note, 500), byName, createdAt: now })
      tell(b.userId as string, `Your service hours were changed: ${minutes > 0 ? "+" : "-"}${fmtHours(Math.abs(minutes))} on ${fmtDate(b.date)}.${withNote(b.note)}`)
      return null
    }
    case "delete-entry": {
      const gone = svc.entries.find((e) => e.id === b.id)
      if (!gone) return "That adjustment no longer exists."
      svc.entries = svc.entries.filter((e) => e.id !== b.id)
      tell(gone.userId, `An hours change (${gone.minutes >= 0 ? "+" : "-"}${fmtHours(Math.abs(gone.minutes))}) on ${fmtDate(gone.date)} was removed from your record.`)
      return null
    }
    case "override-session": {
      const key = text(b.key, 200)
      if (!key) return "Bad request."
      if (b.void === true) svc.overrides[key] = { minutes: null, void: true, byName, at: now }
      else {
        const minutes = Math.round(Number(b.minutes))
        if (!Number.isFinite(minutes) || minutes < 0 || minutes > 24 * 60) return "Enter between 0 and 24 hours."
        svc.overrides[key] = { minutes, void: false, byName, at: now }
      }
      const [owner, sessDate] = key.split("|")
      if (accounts.some((a) => a.id === owner)) tell(owner, b.void === true ? `Your ${fmtDate(sessDate)} session was removed from your hours.` : `Your ${fmtDate(sessDate)} session now counts as ${fmtHours(Math.round(Number(b.minutes)))}.`)
      return null
    }
    case "clear-override": {
      const clearKey = text(b.key, 200)
      delete svc.overrides[clearKey]
      const [owner2, sessDate2] = clearKey.split("|")
      if (accounts.some((a) => a.id === owner2)) tell(owner2, `Your ${fmtDate(sessDate2)} session now counts the way the sign-in sheet says.`)
      return null
    }
    case "decide-hours": {
      const r = svc.requests.find((x) => x.id === b.id)
      if (!r) return "That request no longer exists."
      if (b.decision === "approve") {
        const minutes = b.minutes === undefined || b.minutes === null ? r.minutes : Math.round(Number(b.minutes))
        if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 24 * 60) return "Enter between a minute and 24 hours."
        r.status = "approved"; r.approvedMinutes = minutes
      } else if (b.decision === "deny") { r.status = "denied"; r.approvedMinutes = null }
      else return "Bad request."
      r.adminNote = text(b.adminNote, 500); r.decidedAt = now; r.decidedByName = byName
      tell(r.userId, r.status === "approved"
        ? `Your missing-hours request for ${fmtDate(r.date)} was approved (${fmtHours(r.approvedMinutes ?? r.minutes)} counted).${withNote(r.adminNote)}`
        : `Your missing-hours request for ${fmtDate(r.date)} was denied.${withNote(r.adminNote)}`)
      return null
    }
    case "reopen-hours": {
      const r = svc.requests.find((x) => x.id === b.id)
      if (!r) return "That request no longer exists."
      r.status = "pending"; r.approvedMinutes = null; r.decidedAt = null; r.decidedByName = ""
      tell(r.userId, `Your missing-hours request for ${fmtDate(r.date)} is being reviewed again.`)
      return null
    }
    case "remove-request": {
      // Take a missing-hours request away completely (an approved one stops counting).
      const r = svc.requests.find((x) => x.id === b.id)
      if (!r) return "That request no longer exists."
      svc.requests = svc.requests.filter((x) => x.id !== b.id)
      tell(r.userId, `Your missing-hours request for ${fmtDate(r.date)} was removed${r.status === "approved" ? `, so its ${fmtHours(r.approvedMinutes ?? r.minutes)} no longer count` : ""}.`)
      return null
    }
    case "remove-semester-hours": {
      // Admin only: remove every set of hours one volunteer has in one semester (adjustments, requests, and sheet sessions).
      if (!personOk(b.userId)) return "Pick a volunteer."
      const key = text(b.semester, 10)
      if (!/^\d{4}-[0-2]$/.test(key)) return "Pick a semester."
      const owner = b.userId as string
      const inSem = (d: string) => semesterOf(d).key === key
      svc.entries = svc.entries.filter((e) => !(e.userId === owner && inSem(e.date)))
      svc.requests = svc.requests.filter((r) => !(r.userId === owner && inSem(r.date)))
      for (const s of c.sessions ?? []) if (s.userId === owner && inSem(s.date)) svc.overrides[s.key] = { minutes: null, void: true, byName, at: now }
      tell(owner, `Your ${semesterLabelOf(key)} service hours were removed.`)
      return null
    }
    case "set-cutoff": {
      // The one standing cutoff: it applies to everyone's hours on every day until it is changed or removed.
      const t = text(b.time, 5)
      if (t === "") svc.cutoffTime = ""
      else if (TIME.test(t) && (toMin(t) as number) < 1440) svc.cutoffTime = t
      else return "Enter a valid time."
      return null
    }
    case "set-attendance": {
      if (!personOk(b.userId) || !dateOk(b.date)) return "Pick a volunteer and a date."
      svc.attOverrides = svc.attOverrides.filter((o) => !(o.userId === b.userId && o.date === b.date))
      if (b.status === "clear") { tell(b.userId as string, `Your attendance for ${fmtDate(b.date)} was set back to what the spreadsheet says.`); return null } // back to whatever the spreadsheet says
      if (!["present", "absent", "none"].includes(b.status as string)) return "Bad request."
      svc.attOverrides.push({ userId: b.userId as string, date: b.date, status: b.status as "present", byName, at: now })
      tell(b.userId as string, b.status === "none" ? `${fmtDate(b.date)} was removed from your attendance record.` : `Your attendance for ${fmtDate(b.date)} was changed to ${b.status === "present" ? "Present" : "Absent"}.`)
      return null
    }
    case "grant-hours": {
      // "Add custom day": the same hours to everyone, to some roles, or to some people, for a reason.
      const ids = grantTargets(b.target, accounts)
      const hours = Number(b.hours), minutes = Math.round(hours * 60)
      const why = text(b.why, 120), adminDesc = text(b.adminDesc, 1000)
      if (!dateOk(b.date) || b.date > todayET()) return "Pick the day (today or earlier)."
      if (!why) return "Give a reason."
      if (adminDesc.length < 5) return "Write the Admin Description (volunteers will see it)."
      if (!Number.isFinite(hours) || minutes <= 0 || minutes > 24 * 60) return "Enter between a few minutes and 24 hours."
      if (ids.length === 0) return "Choose who gets the hours."
      for (const userId of ids) {
        svc.entries.push({ id: uid(), userId, date: b.date, minutes, note: why, adminDesc, customDay: true, byName, createdAt: now })
        tell(userId, `You received ${fmtHours(minutes)} for "${why}" (${fmtDate(b.date)}). Admin Description: ${adminDesc.slice(0, 160)}`)
      }
      return null
    }
    case "decide-attendance": {
      const r = svc.attRequests.find((x) => x.id === b.id)
      if (!r) return "That request no longer exists."
      if (b.decision === "approve") {
        r.status = "approved"
        svc.attOverrides = svc.attOverrides.filter((o) => !(o.userId === r.userId && o.date === r.date))
        svc.attOverrides.push({ userId: r.userId, date: r.date, status: r.wanted, byName, at: now })
      } else if (b.decision === "deny") r.status = "denied"
      else return "Bad request."
      r.adminNote = text(b.adminNote, 500); r.decidedAt = now; r.decidedByName = byName
      tell(r.userId, `Your attendance change request for ${fmtDate(r.date)} was ${r.status === "approved" ? "approved" : "denied"}.${withNote(r.adminNote)}`)
      return null
    }
  }
  return "Unknown action."
}

type Detail = { label: string; value: string }
/** A short sentence plus labelled facts about an hours edit, for the admin who has to approve it. */
async function describe(b: Record<string, unknown>, c: Ctx): Promise<{ summary: string; userId: string | null; details: Detail[] }> {
  const nameOf = (id: unknown) => c.accounts.find((a) => a.id === id)?.name ?? "Unknown"
  const day = (d: unknown) => (typeof d === "string" && DATE.test(d) ? fmtDate(d) : "")
  const signed = (m: number) => `${m >= 0 ? "+" : "-"}${fmtHM(Math.abs(m))} (${m >= 0 ? "+" : "-"}${fmtHours(Math.abs(m))})`
  const note = text(b.note, 500)
  const out = (summary: string, userId: string | null, details: Detail[]) => ({ summary, userId, details: details.filter((d) => d.value) })

  switch (b.action) {
    case "adjust-hours": {
      const m = Math.round(Number(b.minutes))
      return out(`${m > 0 ? "Add" : "Subtract"} ${fmtHours(Math.abs(m))} ${m > 0 ? "to" : "from"} ${nameOf(b.userId)}`, b.userId as string, [
        { label: "Volunteer", value: nameOf(b.userId) }, { label: "Date", value: day(b.date) }, { label: "Change", value: signed(m) }, { label: "Note shown on the entry", value: note },
      ])
    }
    case "delete-entry": {
      const e = c.svc.entries.find((x) => x.id === b.id)
      return out(`Delete a ${e ? signed(e.minutes) : ""} adjustment`, e?.userId ?? null, [
        { label: "Volunteer", value: e ? nameOf(e.userId) : "" }, { label: "Date", value: e ? day(e.date) : "" }, { label: "Adjustment being deleted", value: e ? signed(e.minutes) : "" },
        { label: "Its note", value: e?.note ?? "" }, { label: "Added by", value: e?.byName ?? "" },
      ])
    }
    case "override-session":
    case "clear-override": {
      const key = text(b.key, 200)
      const [uidPart, date, signIn] = key.split("|")
      const sheet = await readSheet(resolveSheetUrl(c.svc.sheetUrl), c.accounts)
      const sess = sheet.connected ? sheet.sessions.find((x) => x.key === key) : undefined
      const nowNow = nowET()
      const current = sess ? fmtHM(calcSession(sess, c.svc, nowNow).minutes) : ""
      const after = sess ? fmtHM(calcSession(sess, { ...c.svc, overrides: Object.fromEntries(Object.entries(c.svc.overrides).filter(([k]) => k !== key)) }, nowNow).minutes) : ""
      const base: Detail[] = [
        { label: "Volunteer", value: nameOf(uidPart) }, { label: "Date", value: day(date) },
        { label: "Signed in", value: fmtTime(signIn ?? "") }, { label: "Signed out", value: sess ? (sess.signOut ? fmtTime(sess.signOut) : "not signed out") : "" },
        { label: "Counts now", value: current },
      ]
      if (b.action === "clear-override") return out(`Put ${nameOf(uidPart)}'s ${day(date)} session back to the spreadsheet`, uidPart, [...base, { label: "Will count", value: after }])
      return out(b.void === true ? `Remove ${nameOf(uidPart)}'s ${day(date)} session` : `Change ${nameOf(uidPart)}'s ${day(date)} session`, uidPart, [...base, { label: "Will count", value: b.void === true ? "0h 00m (removed)" : fmtHM(Math.round(Number(b.minutes) || 0)) }])
    }
    case "reopen-hours": {
      const r = c.svc.requests.find((x) => x.id === b.id)
      return out(`Reopen ${r ? nameOf(r.userId) + "'s" : "a"} missing-hours request`, r?.userId ?? null, [
        { label: "Volunteer", value: r ? nameOf(r.userId) : "" }, { label: "Date", value: r ? day(r.date) : "" },
        { label: "Time", value: r ? `${fmtTime(r.startTime)} – ${fmtTime(r.endTime)}` : "" }, { label: "Asked for", value: r ? fmtHM(r.minutes) : "" },
        { label: "Volunteer's description", value: r?.desc ?? "" }, { label: "Currently", value: r ? `${r.status}${r.status === "approved" && r.approvedMinutes !== null ? ` (${fmtHM(r.approvedMinutes)} counted)` : ""}` : "" },
        { label: "Reviewed by", value: r?.decidedByName ?? "" },
      ])
    }
    case "grant-hours": {
      const ids = grantTargets(b.target, c.accounts)
      const names = ids.map((id) => nameOf(id))
      const t = (b.target ?? {}) as { mode?: string; roles?: string[] }
      const who = t.mode === "everyone" ? `Everyone (${ids.length} volunteers)` : t.mode === "roles" ? `Role${(t.roles?.length ?? 0) === 1 ? "" : "s"}: ${(t.roles ?? []).join(", ")} (${ids.length} people)` : `${ids.length} ${ids.length === 1 ? "person" : "people"}: ${names.slice(0, 12).join(", ")}${names.length > 12 ? ` and ${names.length - 12} more` : ""}`
      const mins = Math.round(Number(b.hours) * 60)
      return out(`Custom day "${text(b.why, 120)}": give ${fmtHours(mins)} each to ${t.mode === "everyone" ? "everyone" : t.mode === "roles" ? "chosen roles" : ids.length + (ids.length === 1 ? " person" : " people")}`, null, [
        { label: "Who gets hours", value: who }, { label: "Date", value: day(b.date) }, { label: "Hours each", value: `${fmtHM(mins)} (${fmtHours(mins)})` },
        { label: "Reason", value: text(b.why, 120) }, { label: "Admin Description (volunteers will see)", value: text(b.adminDesc, 1000) },
      ])
    }
    case "remove-request": {
      const r = c.svc.requests.find((x) => x.id === b.id)
      return out(`Remove ${r ? nameOf(r.userId) + "'s" : "a"} missing-hours request`, r?.userId ?? null, [
        { label: "Volunteer", value: r ? nameOf(r.userId) : "" }, { label: "Date", value: r ? day(r.date) : "" },
        { label: "Time", value: r ? `${fmtTime(r.startTime)} – ${fmtTime(r.endTime)}` : "" }, { label: "Asked for", value: r ? fmtHM(r.minutes) : "" },
        { label: "Counted now", value: r && r.status === "approved" ? fmtHM(r.approvedMinutes ?? r.minutes) : "0h 00m" },
        { label: "Volunteer's description", value: r?.desc ?? "" }, { label: "Status", value: r?.status ?? "" },
      ])
    }
    case "set-cutoff": {
      const t = text(b.time, 5)
      return out(t ? `Set the daily cutoff to ${fmtTime(t)} for everyone` : "Remove the daily cutoff", null, [
        { label: "Applies to", value: "Everyone's hours, every day, until it is changed" },
        { label: "Current cutoff", value: c.svc.cutoffTime ? fmtTime(c.svc.cutoffTime) : "none" },
        { label: "New cutoff", value: t ? fmtTime(t) : "none (removed)" },
      ])
    }
  }
  return out("A change", null, [])
}

// One route, many small actions: volunteer actions, then attendance management, then hour changes.
export async function POST(request: Request) {
  const g = await guard()
  if ("res" in g) return g.res
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!b || typeof b.action !== "string") return fail("Bad request.")
  const action = b.action
  const isAdmin = g.user.role === "Admin"
  const db = await readDB("accounts", "service", "notifications")
  const svc = db.service
  pruneReviewed(svc) // saved along with whatever this action changes
  const today = todayET()
  const now = new Date().toISOString()
  const me = g.user.id
  const ctx: Ctx = { svc, accounts: db.accounts, byName: g.user.name, now, notify: (userId, text) => notify(db.notifications, userId, text) }
  const done = async (extra: Record<string, unknown> = {}) => { await writeDB(db); return NextResponse.json({ ok: true, ...extra }) }

  // ----- volunteers (admins may not file requests: they just make the change) -----
  if (action === "request-hours") {
    if (isAdmin) return fail("Admins can add hours directly.")
    const startTime = text(b.startTime, 5), endTime = text(b.endTime, 5), desc = text(b.desc, 1000)
    if (!dateOk(b.date) || b.date > today) return fail("Pick the day you worked (not a future day).")
    if (!TIME.test(startTime) || !TIME.test(endTime)) return fail("Enter your start and end times.")
    const minutes = (toMin(endTime) ?? 0) - (toMin(startTime) ?? 0)
    if (minutes <= 0) return fail("The end time must be after the start time.")
    if (minutes > 16 * 60) return fail("That's more than 16 hours. Split it into separate days.")
    if (desc.length < 5) return fail("Describe what you did (required for missing hours).")
    if (svc.requests.filter((r) => r.userId === me && r.status === "pending").length >= 20) return fail("You have too many pending requests. Wait for an admin to review them.")
    svc.requests.push({ id: uid(), userId: me, date: b.date, startTime, endTime, minutes, desc, status: "pending", approvedMinutes: null, adminNote: "", createdAt: now, decidedAt: null, decidedByName: "" })
    return done()
  }
  if (action === "request-attendance") {
    if (isAdmin) return fail("Admins can change attendance directly.")
    const reason = text(b.reason, 1000)
    if (!dateOk(b.date) || b.date > today) return fail("Pick a day that has already happened.")
    if (b.wanted !== "present" && b.wanted !== "absent") return fail("Choose present or absent.")
    if (reason.length < 5) return fail("Explain why (required).")
    if (svc.attRequests.some((r) => r.userId === me && r.date === b.date && r.status === "pending")) return fail("You already have a pending request for that day.")
    svc.attRequests.push({ id: uid(), userId: me, date: b.date, wanted: b.wanted, reason, status: "pending", adminNote: "", createdAt: now, decidedAt: null, decidedByName: "" })
    return done()
  }
  if (action === "cancel-request") {
    const list = b.kind === "attendance" ? svc.attRequests : svc.requests
    const i = list.findIndex((r) => r.id === b.id && r.userId === me && r.status === "pending")
    if (i < 0) return fail("Only your own pending requests can be cancelled.")
    list.splice(i, 1)
    return done()
  }
  if (action === "set-note") {
    const key = text(b.key, 200)
    if (!key || !(isAdmin || key.startsWith(me + "|"))) return fail("You can only describe your own sessions.")
    const note = text(b.note, 1000)
    if (note) svc.notes[key] = note
    else delete svc.notes[key]
    return done()
  }

  // ----- managers -----
  const perms = await permsFor(g.user)
  const canAtt = isAdmin || perms.includes("manageAttendance")
  const canHours = perms.includes("manageHours")

  if (action === "cancel-proposal") {
    const i = svc.proposals.findIndex((p) => p.id === b.id && p.proposedBy === me && p.status === "pending")
    if (i < 0) return fail("Only your own pending hours edit requests can be cancelled.")
    svc.proposals.splice(i, 1)
    return done()
  }

  // Clear reviewed (approved/denied) requests off a list. Admins clear volunteer hours/attendance requests and any Senior Lead request;
  // a Senior Lead can clear their own reviewed hours edit requests. Waiting ones are never cleared, and approved hours stay in the total.
  if (action === "clear-reviewed") {
    if (b.kind === "proposals") {
      if (!isAdmin && !canHours) return fail("You don't have permission to do that.", 403)
      if (isAdmin) svc.proposals = svc.proposals.filter((p) => p.status === "pending") // the admin's clear deletes them
      else for (const p of svc.proposals) if (p.proposedBy === me && p.status !== "pending") p.leadCleared = true // a lead's clear only hides them from the lead
      return done()
    }
    if (!isAdmin) return fail("Admins only.", 403)
    if (b.kind !== "hours" && b.kind !== "attendance") return fail("Bad request.")
    clearReviewed(svc, b.kind)
    return done()
  }

  if (ATT_ACTIONS.has(action)) {
    if (!canAtt) return fail("You don't have permission to do that.", 403)
    // Nobody but an admin changes their own attendance.
    const target = action === "set-attendance" ? b.userId : svc.attRequests.find((r) => r.id === b.id)?.userId
    if (!isAdmin && target === me) return fail("Ask an admin to change your own attendance.", 403)
    const err = apply(b, ctx)
    return err ? fail(err) : done()
  }

  // Approving or denying a volunteer's missing-hours request is a normal review: a Senior Lead may do it directly (not for their own request).
  if (action === "decide-hours") {
    if (!isAdmin && !canHours) return fail("You don't have permission to do that.", 403)
    if (!isAdmin && svc.requests.find((r) => r.id === b.id)?.userId === me) return fail("Ask an admin to review your own request.", 403)
    const err = apply(b, ctx)
    return err ? fail(err) : done()
  }

  if (HOUR_ACTIONS.has(action)) {
    if (isAdmin) {
      const err = apply(b, ctx)
      return err ? fail(err) : done()
    }
    if (!canHours) return fail("You don't have permission to do that.", 403)
    const reason = text(b.reason, 1000)
    if (reason.length < 5) return fail("Write a reason for the admin (at least a few words).")
    // A lead's change is checked now (on a throwaway copy) but only saved as a proposal.
    const trial = apply(b, { ...ctx, svc: structuredClone(svc), notify: () => {} })
    if (trial) return fail(trial)
    if (svc.proposals.filter((p) => p.proposedBy === me && p.status === "pending").length >= 100) return fail("You have too many hours edit requests waiting. Ask an admin to review them.")
    const d = await describe(b, ctx)
    const payload = Object.fromEntries(PAYLOAD_FIELDS.filter((k) => b[k] !== undefined).map((k) => [k, b[k]]))
    svc.proposals.push({ id: uid(), action, payload, summary: d.summary, userId: d.userId, userName: d.userId ? ctx.accounts.find((a) => a.id === d.userId)?.name ?? "" : "", reason, details: d.details, proposedBy: me, proposedByName: g.user.name, createdAt: now, status: "pending", adminNote: "", decidedAt: null, decidedByName: "" })
    return done({ proposed: true })
  }

  // ----- admins only -----
  if (!isAdmin) return fail("Admins only.", 403)
  if (action === "remove-semester-hours") {
    const sheet = await readSheet(resolveSheetUrl(svc.sheetUrl), db.accounts) // sheet sessions in that semester are voided too
    const err = apply(b, { ...ctx, sessions: sheet.connected ? sheet.sessions : [] })
    return err ? fail(err) : done()
  }
  if (action === "set-att-alert") {
    const below = Math.round(Number(b.below))
    if (!Number.isFinite(below) || below < 1 || below > 100) return fail("Enter a percent from 1 to 100.")
    svc.attSettings = { alertEnabled: b.enabled === true, alertBelow: below }
    return done()
  }
  if (action === "dismiss-att-alert") {
    for (const a of svc.attAlerts) if (b.id === "all" || a.id === b.id) a.dismissed = true
    return done()
  }
  if (action === "decide-proposal") {
    const p = svc.proposals.find((x) => x.id === b.id)
    if (!p) return fail("That hours edit request no longer exists.")
    if (p.status !== "pending") return fail("That hours edit request was already reviewed.")
    if (b.decision === "approve") {
      const err = apply(p.payload, ctx)
      if (err) return fail(`Can't apply it any more: ${err}`)
      p.status = "approved"
      notify(db.notifications, p.proposedBy, `Your hours edit request was approved and applied: ${p.summary}${withNote(b.adminNote)}`)
    } else if (b.decision === "deny") { p.status = "denied"; notify(db.notifications, p.proposedBy, `Your hours edit request was denied: ${p.summary}${withNote(b.adminNote)}`) }
    else return fail("Bad request.")
    p.adminNote = text(b.adminNote, 500); p.decidedAt = now; p.decidedByName = g.user.name
    return done()
  }
  return fail("Unknown action.")
}
