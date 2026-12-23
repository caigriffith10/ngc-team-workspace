// Shared by the browser and the server. No Node imports here.
// Attendance and service hours: a check-in at a class is worth 3 hours; admins can add or subtract.
import type { ScheduleDay, ServiceData } from "./types"

export const SESSION_MINUTES = 180

export type Semester = { key: string; label: string }
/** Spring = Jan to May, Summer = Jun to Jul, Fall = Aug to Dec. Change the months here if the program's semesters differ. */
export function semesterOf(date: string): Semester {
  const y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7))
  const [i, name] = m <= 5 ? [0, "Spring"] : m <= 7 ? [1, "Summer"] : [2, "Fall"]
  return { key: `${y}-${i}`, label: `${name} ${y}` }
}

export type HoursLine = { id: string; date: string; minutes: number; what: string; kind: "class" | "adjust" }

/** One person's hours, newest first. A cancelled class counts for nothing. */
export function hoursFor(userId: string, svc: ServiceData, schedule: ScheduleDay[]): HoursLine[] {
  const days = new Map(schedule.map((d) => [d.date, d]))
  const lines: HoursLine[] = []
  for (const c of svc.checkins) {
    const day = days.get(c.date)
    if (c.userId === userId && !day?.cancelled) lines.push({ id: c.id, date: c.date, minutes: c.minutes, what: (day?.title || "Class") + (c.signOut && c.minutes < SESSION_MINUTES ? ` (signed out ${c.signOut})` : ""), kind: "class" })
  }
  for (const e of svc.entries) if (e.userId === userId) lines.push({ id: e.id, date: e.date, minutes: e.minutes, what: e.note || "Adjustment", kind: "adjust" })
  return lines.sort((a, b) => (a.date < b.date ? 1 : -1))
}

export const totalMinutes = (lines: HoursLine[]) => lines.reduce((t, l) => t + l.minutes, 0)
export const fmtHours = (min: number) => `${Number((min / 60).toFixed(2))} hrs`
export const fmtDate = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" })

/** Every semester that has anything in it, newest first. */
export const semestersIn = (dates: string[]): Semester[] => [...new Map(dates.map((d) => [semesterOf(d).key, semesterOf(d)])).values()].sort((a, b) => (a.key < b.key ? 1 : -1))

/** A spreadsheet-safe CSV cell (a leading = + - @ would otherwise run as a formula). */
export const csvCell = (v: string | number) => {
  const s = String(v)
  return `"${(typeof v === "string" && /^[=+\-@]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`
}
