// Shared by the browser and the server. No Node imports here.
// Attendance and service hours: hours come from the spreadsheet; admins can change them.
import { type Checkin, type HoursEntry, type HoursRequest, type ServiceData, type SheetSession } from "./types"

/** The student attendance script (its own spreadsheet). */
export const STUDENT_SIGN_IN_URL = "https://tinyurl.com/nextgen-attendance"

/** The absence form of the Google script (scripts/volunteer-signin); it writes to the sheet's "Absence Log". */
export const ABSENCE_URL = "https://script.google.com/macros/s/AKfycbyWMWYOWUVtaqolz--rcY1Ur6CVPHJ7SCcimRGUI7r_AQrwrCdSBCDowulYUqEVeH1i/exec"

/** The same script's volunteer sign-in form. */
export const VOLUNTEER_SIGN_IN_URL = `${ABSENCE_URL}?page=signin`

/** Today's date in Georgia time, so "today" doesn't flip at 7pm. */
export const todayET = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date())

export const toMin = (t: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*(?:([ap])\.?m\.?)?$/i.exec(t) // AM/PM: typed by hand into the sheet
  if (!m || (m[3] && (Number(m[1]) < 1 || Number(m[1]) > 12))) return null
  const h = m[3] ? (Number(m[1]) % 12) + (m[3].toLowerCase() === "p" ? 12 : 0) : Number(m[1])
  return h * 60 + Number(m[2])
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
  capped: boolean // the day's cutoff shortened it
  voided: boolean
  edited: boolean // admin set the minutes by hand
  endTime: string // the end that was used ("" when none)
}

/** The spreadsheet gives the hours; the cutoff time and the admin's changes go on top. */
export function calcSession(s: SheetSession, svc: ServiceData): SessionCalc {
  const out = s.signOut ? toMin(s.signOut) : null
  const cutoff = svc.cutoffTime ? toMin(svc.cutoffTime) : null // one standing cutoff for every day
  const capped = out !== null && cutoff !== null && out > cutoff
  // Never more than sign-in (9 AM at the earliest) to the cutoff: the recorded time already stops at noon.
  const raw = capped ? Math.max(0, Math.min(s.minutes, cutoff! - Math.max(toMin(s.signIn) ?? 0, 9 * 60))) : s.minutes
  const ov = svc.overrides[s.key]
  const voided = !!ov?.void
  const edited = !!ov && !ov.void && ov.minutes !== null
  const minutes = voided ? 0 : edited ? ov!.minutes! : raw
  return { minutes, rawMinutes: raw, capped, voided, edited, endTime: capped ? minToTime(cutoff!) : s.signOut }
}

/** Each check-in as a class day. A cancelled class counts for nothing, unless another class ran that day. */
export function toSessions(checkins: Checkin[], accounts: { id: string; name: string }[], schedule: { date: string; cancelled?: boolean }[]): SheetSession[] {
  const names = new Map(accounts.map((a) => [a.id, a.name]))
  const off = (date: string) => { const days = schedule.filter((d) => d.date === date); return days.length > 0 && days.every((d) => d.cancelled) }
  return checkins.filter((c) => !c.removed && names.has(c.userId) && !off(c.date))
    .map((c) => ({ key: c.id, userId: c.userId, name: names.get(c.userId)!, date: c.date, signIn: c.timeIn ?? "", signOut: c.signOut ?? "", minutes: c.minutes }))
}

/** Why this admin can't change that account, or "". Admins manage volunteers and themselves; only the root manages other admins and roles. */
export function accountDenial(actor: { id: string; root?: boolean }, target: { id: string; role: string; root?: boolean }, role: string = target.role): string {
  if (target.role === "Admin" && target.id !== actor.id && !actor.root) return "Admins can't change other admins."
  if (role !== target.role && (!actor.root || target.root)) return "Only the root account decides who is an admin."
  return ""
}

/** Everything that adds to (or takes from) one person's hours, newest first. */
export type HoursLine =
  | { kind: "session"; id: string; date: string; sortKey: string; session: SheetSession; calc: SessionCalc; note: string }
  | { kind: "adjust"; id: string; date: string; sortKey: string; entry: HoursEntry; minutes: number }
  | { kind: "request"; id: string; date: string; sortKey: string; request: HoursRequest; minutes: number }

export function hoursFor(userId: string, sessions: SheetSession[], svc: ServiceData): { lines: HoursLine[]; totalMin: number } {
  const lines: HoursLine[] = []
  for (const s of sessions) if (s.userId === userId) lines.push({ kind: "session", id: s.key, date: s.date, sortKey: `${s.date} ${s.signIn}`, session: s, calc: calcSession(s, svc), note: svc.notes[s.key] ?? "" })
  for (const e of svc.entries) if (e.userId === userId) lines.push({ kind: "adjust", id: e.id, date: e.date, sortKey: `${e.date} ~${e.createdAt}`, entry: e, minutes: e.minutes })
  for (const r of svc.requests) if (r.userId === userId) lines.push({ kind: "request", id: r.id, date: r.date, sortKey: `${r.date} ${r.startTime || "00:00"}`, request: r, minutes: r.status === "approved" ? r.approvedMinutes ?? r.minutes : 0 })
  lines.sort((a, b) => (a.sortKey < b.sortKey ? 1 : -1))
  const minutesOf = (l: HoursLine) => (l.kind === "session" ? l.calc.minutes : l.minutes)
  return { lines, totalMin: lines.reduce((t, l) => t + minutesOf(l), 0) }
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
/** The latest Fall and Spring that have started, oldest first: Dec 2026 gives Spring 2026 and Fall 2026, Feb 2027 gives Fall 2026 and Spring 2027. */
export function fallAndSpring(today: string): Semester[] {
  const y = Number(today.slice(0, 4)), fallYear = Number(today.slice(5, 7)) >= 8 ? y : y - 1
  return [semesterOf(`${y}-01-01`), semesterOf(`${fallYear}-08-01`)].sort((a, b) => (a.key < b.key ? -1 : 1))
}
export const minutesIn = (lines: HoursLine[], key: string) => lines.filter((l) => semesterOf(l.date).key === key).reduce((t, l) => t + lineMinutes(l), 0)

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
  id: r.id, userId: r.userId, date: r.date, minutes: r.approvedMinutes ?? r.minutes, // the request's id, so two tidies make one entry
  note: `Approved missing-hours request: ${r.desc}`.slice(0, 500), byName: r.decidedByName || "Admin", createdAt: r.decidedAt ?? fallbackIso,
})

/** Clears every reviewed (approved or denied) request right now. Waiting ones stay. Approved hours stay in the total. */
export function clearReviewed(svc: ServiceData, old: (r: HoursRequest) => boolean = () => true): boolean {
  const gone = svc.requests.filter((r) => r.status !== "pending" && old(r))
  if (!gone.length) return false
  for (const r of gone) if (r.status === "approved") svc.entries.push(approvedAsEntry(r, new Date().toISOString()))
  svc.requests = svc.requests.filter((r) => !gone.includes(r))
  return true
}
export const pruneReviewed = (svc: ServiceData, nowMs: number = Date.now()) =>
  clearReviewed(svc, (r) => !!r.decidedAt && Date.parse(r.decidedAt) < nowMs - REQUEST_RETENTION_DAYS * 86_400_000)

/** A spreadsheet-safe CSV cell (a leading = + - @ would otherwise run as a formula). */
export const csvCell = (v: string | number) => {
  const s = String(v)
  return `"${(typeof v === "string" && /^[=+\-@]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`
}
