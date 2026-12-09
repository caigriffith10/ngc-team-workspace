import { attStats, daysFor, semesterOf } from "./service"
import type { Account, ServiceData, SheetAtt, SheetSession } from "./types"

/** Semesters whose last scheduled NextGen meeting is before today, oldest first. */
function endedSemesters(schedule: { date: string }[], today: string) {
  const ends = new Map<string, { label: string; end: string }>()
  for (const d of schedule) {
    const s = semesterOf(d.date)
    const e = ends.get(s.key)
    if (!e || d.date > e.end) ends.set(s.key, { label: s.label, end: d.date })
  }
  return [...ends.entries()].filter(([, v]) => v.end < today).sort((a, b) => (a[1].end < b[1].end ? -1 : 1))
}

/** Is there a finished semester still waiting to be checked? (Cheap: lets callers skip fetching the spreadsheet when not.) */
export function attendanceCheckDue(svc: ServiceData, schedule: { date: string }[], today: string): boolean {
  const ended = endedSemesters(schedule, today)
  if (ended.length === 0) return false
  const older = ended.slice(0, -1).some(([k]) => !svc.attChecked.includes(k))
  return older || (svc.attSettings.alertEnabled && !svc.attChecked.includes(ended[ended.length - 1][0]))
}

/**
 * Low-attendance alerts for the admin. Nothing is checked until a semester is over, and a semester is over the day after
 * its last NextGen meeting on the schedule. Then everyone whose attendance for that semester is below the admin's chosen
 * percent gets an alert (once per semester). Returns true if the service data changed (the caller saves it).
 *
 * Only the most recent finished semester is checked; older ones are marked as handled without alerts, so turning the
 * option on later doesn't dump the whole history on the admin.
 */
export function evaluateAttendanceAlerts(
  svc: ServiceData,
  accounts: Account[],
  schedule: { date: string }[],
  sheet: { attendance: SheetAtt[]; sessions: SheetSession[] } | null,
  today: string,
): boolean {
  const ended = endedSemesters(schedule, today)
  if (ended.length === 0) return false

  let changed = false
  for (const [k] of ended.slice(0, -1)) if (!svc.attChecked.includes(k)) { svc.attChecked.push(k); changed = true }

  const [key, info] = ended[ended.length - 1]
  if (svc.attChecked.includes(key) || !svc.attSettings.alertEnabled || !sheet) return changed // no sheet yet: try again next time

  const plain = schedule.map((d) => ({ date: d.date, title: "" }))
  for (const a of accounts) {
    if (a.role === "Admin") continue
    const days = daysFor(a.id, sheet.attendance, sheet.sessions, svc.attOverrides, plain, today).filter((d) => semesterOf(d.date).key === key)
    const st = attStats(days)
    if (st.counted > 0 && st.percent !== null && st.percent < svc.attSettings.alertBelow) {
      svc.attAlerts.push({ id: `${key}|${a.id}`, userId: a.id, semesterKey: key, semesterLabel: info.label, percent: st.percent, below: svc.attSettings.alertBelow, at: new Date().toISOString(), dismissed: false })
    }
  }
  svc.attChecked.push(key)
  if (svc.attAlerts.length > 200) svc.attAlerts = svc.attAlerts.slice(-200)
  return true
}
