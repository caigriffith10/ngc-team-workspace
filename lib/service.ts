// Shared by the browser and the server. No Node imports here.
// Turns spreadsheet rows + admin changes into hours and attendance numbers.
import { uid, type AttOverride, type AttStatus, type HoursEntry, type HoursRequest, type ServiceData, type SheetAtt, type SheetSession } from "./types"

export const toMin = (t: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t)
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}
export const minToTime = (n: number) => `${String(Math.floor(n / 60) % 24).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`

/** "Now" in Georgia time, as the server reports it. */
export type Now = { date: string; minutes: number }
export const nowET = (): Now => {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date())
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "00"
  return { date: `${g("year")}-${g("month")}-${g("day")}`, minutes: Number(g("hour")) * 60 + Number(g("minute")) }
}

export const fmtHM = (min: number): string => {
  const neg = min < 0
  const a = Math.abs(Math.round(min))
  const h = Math.floor(a / 60), m = a % 60
  return `${neg ? "-" : ""}${h}h ${String(m).padStart(2, "0")}m`
}
export const fmtHours = (min: number) => `${(min / 60).toFixed(2).replace(/\.?0+$/, "")} hrs`
export const fmtTime = (t: string) => {
  const m = toMin(t)
  if (m === null) return ""
  const h = Math.floor(m / 60) % 24
  return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`
}
export const fmtDate = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" })

export type SessionCalc = {
  minutes: number // what counts after cutoff and admin changes
  rawMinutes: number // what the spreadsheet alone gives, before the admin's changes
  live: boolean // signed in right now (counting up)
  noSignOut: boolean // a past day with no sign-out and no cutoff: counts 0 until an admin steps in
  capped: boolean // the day's cutoff shortened it
  voided: boolean
  edited: boolean // admin set the minutes by hand
  endTime: string // the end that was used ("" when none)
}

export function calcSession(s: SheetSession, svc: ServiceData, now: Now): SessionCalc {
  const start = toMin(s.signIn) ?? 0
  const outRaw = s.signOut ? toMin(s.signOut) : null
  const cutoff = svc.cutoffTime ? toMin(svc.cutoffTime) : null // one standing cutoff for every day
  let end: number | null = null
  let live = false, noSignOut = false, capped = false

  if (outRaw !== null) end = outRaw < start ? outRaw + 1440 : outRaw
  else if (s.date === now.date) {
    end = now.minutes
    live = cutoff === null || now.minutes < cutoff
  } else if (s.date < now.date) {
    if (cutoff !== null) end = cutoff
    else noSignOut = true
  }
  if (end !== null && cutoff !== null && end > cutoff) { end = cutoff; capped = true; live = false }
  const raw = end === null ? 0 : Math.max(0, end - start)

  const ov = svc.overrides[s.key]
  const voided = !!ov?.void
  const edited = !!ov && !ov.void && ov.minutes !== null
  const minutes = voided ? 0 : edited ? ov!.minutes! : raw
  return { minutes, rawMinutes: raw, live: live && !voided && !edited, noSignOut: noSignOut && !voided && !edited, capped, voided, edited, endTime: end === null ? "" : minToTime(end) }
}

/** Everything that adds to (or takes from) one person's hours, newest first. */
export type HoursLine =
  | { kind: "session"; id: string; date: string; sortKey: string; session: SheetSession; calc: SessionCalc; note: string }
  | { kind: "adjust"; id: string; date: string; sortKey: string; entry: HoursEntry; minutes: number }
  | { kind: "request"; id: string; date: string; sortKey: string; request: HoursRequest; minutes: number }

export function hoursFor(userId: string, sessions: SheetSession[], svc: ServiceData, now: Now): { lines: HoursLine[]; totalMin: number; liveSession: HoursLine | null } {
  const lines: HoursLine[] = []
  for (const s of sessions) if (s.userId === userId) lines.push({ kind: "session", id: s.key, date: s.date, sortKey: `${s.date} ${s.signIn}`, session: s, calc: calcSession(s, svc, now), note: svc.notes[s.key] ?? "" })
  for (const e of svc.entries) if (e.userId === userId) lines.push({ kind: "adjust", id: e.id, date: e.date, sortKey: `${e.date} ~${e.createdAt}`, entry: e, minutes: e.minutes })
  for (const r of svc.requests) if (r.userId === userId) lines.push({ kind: "request", id: r.id, date: r.date, sortKey: `${r.date} ${r.startTime || "00:00"}`, request: r, minutes: r.status === "approved" ? r.approvedMinutes ?? r.minutes : 0 })
  lines.sort((a, b) => (a.sortKey < b.sortKey ? 1 : -1))
  const minutesOf = (l: HoursLine) => (l.kind === "session" ? l.calc.minutes : l.minutes)
  return { lines, totalMin: lines.reduce((t, l) => t + minutesOf(l), 0), liveSession: lines.find((l) => l.kind === "session" && l.calc.live) ?? null }
}
export const lineMinutes = (l: HoursLine) => (l.kind === "session" ? l.calc.minutes : l.minutes)

// ---------- semesters ----------
export type Semester = { key: string; label: string }
/** Hours are grouped by semester: Spring = Jan to May, Summer = Jun to Jul, Fall = Aug to Dec. Change the months here if the program's semesters differ. */
export function semesterOf(date: string): Semester {
  const y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7))
  const [i, name] = m <= 5 ? [0, "Spring"] : m <= 7 ? [1, "Summer"] : [2, "Fall"]
  return { key: `${y}-${i}`, label: `${name} ${y}` }
}
/** "2026-2" -> "Fall 2026" (the key semesterOf gives). */
export const semesterLabelOf = (key: string) => `${["Spring", "Summer", "Fall"][Number(key.slice(5))] ?? "Semester"} ${key.slice(0, 4)}`
export type SemesterGroup = { semester: Semester; lines: HoursLine[]; minutes: number }
/** One group per semester that has any entries, newest semester first (entries inside keep their newest-first order). */
export function groupBySemester(lines: HoursLine[]): SemesterGroup[] {
  const map = new Map<string, SemesterGroup>()
  for (const l of lines) {
    const sem = semesterOf(l.date)
    const g = map.get(sem.key) ?? { semester: sem, lines: [], minutes: 0 }
    g.lines.push(l)
    g.minutes += lineMinutes(l)
    map.set(sem.key, g)
  }
  return [...map.values()].sort((a, b) => (a.semester.key < b.semester.key ? 1 : -1))
}
/** Hours earned in the semester that today falls in. */
export const semesterMinutes = (lines: HoursLine[], today: string) => lines.filter((l) => semesterOf(l.date).key === semesterOf(today).key).reduce((t, l) => t + lineMinutes(l), 0)

// ---------- attendance ----------
export type DayStatus = { date: string; status: AttStatus | "none"; source: "sheet" | "admin" | "none"; scheduled: boolean; title: string }

/** One person's days, newest first. Admin overrides win; then the spreadsheet; scheduled days with no record stay "none" (never guessed). */
export function daysFor(userId: string, att: SheetAtt[], sessions: SheetSession[], overrides: AttOverride[], schedule: { date: string; title: string }[], today: string): DayStatus[] {
  const map = new Map<string, DayStatus>()
  const title = new Map(schedule.map((d) => [d.date, d.title]))
  const touch = (date: string): DayStatus => {
    let d = map.get(date)
    if (!d) { d = { date, status: "none", source: "none", scheduled: title.has(date), title: title.get(date) ?? "" }; map.set(date, d) }
    return d
  }
  for (const d of schedule) if (d.date <= today) touch(d.date)
  for (const s of sessions) if (s.userId === userId && s.date <= today) { const d = touch(s.date); if (d.source === "none") { d.status = "present"; d.source = "sheet" } }
  for (const a of att) if (a.userId === userId && a.date <= today) { const d = touch(a.date); d.status = a.status; d.source = "sheet" } // an explicit mark beats an implied "present"
  for (const o of overrides) if (o.userId === userId) { const d = touch(o.date); d.status = o.status; d.source = "admin" }
  return [...map.values()].sort((a, b) => (a.date < b.date ? 1 : -1))
}

export type AttStats = { present: number; absent: number; counted: number; percent: number | null }
export function attStats(days: DayStatus[]): AttStats {
  const present = days.filter((d) => d.status === "present").length
  const absent = days.filter((d) => d.status === "absent").length
  const counted = present + absent
  return { present, absent, counted, percent: counted ? Math.round((present / counted) * 100) : null }
}

export type DaySemester = { semester: Semester; days: DayStatus[]; stats: AttStats }
/** One group per semester with attendance days, newest first. */
export function groupDaysBySemester(days: DayStatus[]): DaySemester[] {
  const map = new Map<string, { semester: Semester; days: DayStatus[] }>()
  for (const d of days) {
    const sem = semesterOf(d.date)
    const g = map.get(sem.key) ?? { semester: sem, days: [] }
    g.days.push(d)
    map.set(sem.key, g)
  }
  return [...map.values()].sort((a, b) => (a.semester.key < b.semester.key ? 1 : -1)).map((g) => ({ ...g, stats: attStats(g.days) }))
}

/** Per month (oldest first) for the chart. */
export function byMonth(days: DayStatus[]): { month: string; label: string; present: number; absent: number }[] {
  const m = new Map<string, { present: number; absent: number }>()
  for (const d of days) {
    if (d.status === "none") continue
    const k = d.date.slice(0, 7)
    const v = m.get(k) ?? { present: 0, absent: 0 }
    v[d.status]++
    m.set(k, v)
  }
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([month, v]) => ({
    month, label: new Date(month + "-15T12:00:00").toLocaleDateString([], { month: "short", year: "2-digit" }), ...v,
  }))
}

// ---------- retention ----------
/** Reviewed (approved or denied) requests are removed this many days after they were reviewed. Pending ones are never removed. */
export const REQUEST_RETENTION_DAYS = 100

/**
 * Clears reviewed requests older than the retention period. Returns true if anything changed.
 * An approved missing-hours request is what puts those hours in the total, so it is first turned into a plain
 * hours entry (same date, same hours): clearing the request never lowers anyone's hours.
 * Approved attendance requests and Senior Lead requests already took effect when approved, so they can simply go.
 */
/** An approved missing-hours request, turned into a plain hours entry so its hours survive the request being cleared. */
const approvedAsEntry = (r: HoursRequest, fallbackIso: string): HoursEntry => ({
  id: uid(), userId: r.userId, date: r.date, minutes: r.approvedMinutes ?? r.minutes,
  note: `Approved missing-hours request: ${r.desc}`.slice(0, 500), byName: r.decidedByName || "Admin", createdAt: r.decidedAt ?? fallbackIso,
})

/** Clears every reviewed (approved or denied) request of one kind right now. Waiting ones stay. Approved hours stay in the total. Returns how many were cleared. */
export function clearReviewed(svc: ServiceData, kind: "hours" | "attendance"): number {
  if (kind === "attendance") {
    const n = svc.attRequests.filter((r) => r.status !== "pending").length
    svc.attRequests = svc.attRequests.filter((r) => r.status === "pending")
    return n
  }
  const keep: HoursRequest[] = []
  let n = 0
  for (const r of svc.requests) {
    if (r.status === "pending") { keep.push(r); continue }
    n++
    if (r.status === "approved") svc.entries.push(approvedAsEntry(r, new Date().toISOString()))
  }
  svc.requests = keep
  return n
}

export function pruneReviewed(svc: ServiceData, nowMs: number = Date.now()): boolean {
  const cutoff = nowMs - REQUEST_RETENTION_DAYS * 86_400_000
  const old = (decidedAt: string | null, status: string) => status !== "pending" && !!decidedAt && Date.parse(decidedAt) < cutoff
  let changed = false

  const keepHours: HoursRequest[] = []
  for (const r of svc.requests) {
    if (!old(r.decidedAt, r.status)) { keepHours.push(r); continue }
    changed = true
    if (r.status === "approved") svc.entries.push(approvedAsEntry(r, new Date(nowMs).toISOString()))
  }
  if (keepHours.length !== svc.requests.length) svc.requests = keepHours

  const att = svc.attRequests.filter((r) => !old(r.decidedAt, r.status))
  if (att.length !== svc.attRequests.length) { svc.attRequests = att; changed = true }
  const props = svc.proposals.filter((p) => !old(p.decidedAt, p.status))
  if (props.length !== svc.proposals.length) { svc.proposals = props; changed = true }
  return changed
}
