"use client"

import { useCallback, useEffect, useState } from "react"
import SignInList from "@/components/SignInList"
import { Pill } from "@/components/StatusPill"
import { api, send } from "@/lib/client"
import { SESSION_MINUTES, fmtDate } from "@/lib/service"
import { Absence, Checkin, ScheduleDay } from "@/lib/types"

type Data = { isAdmin: boolean; today: string; schedule: ScheduleDay[]; people: { id: string; name: string }[]; checkins: Checkin[]; absences: Absence[] }
const TONE = { pending: "amber", approved: "green", denied: "red" } as const

export default function AttendancePage() {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [date, setDate] = useState("")
  const [reason, setReason] = useState("")

  const load = useCallback(() => api<Data>("/api/attendance").then(setData).catch((e) => setError(e.message)), [])
  useEffect(() => { void load() }, [load])

  async function act(body: Record<string, unknown>) {
    setBusy(true); setError("")
    try { await api("/api/attendance", send("POST", body)); await load(); return true }
    catch (e) { setError((e as Error).message); return false }
    finally { setBusy(false) }
  }

  if (!data) return <main className="dash-main"><p className="muted">{error || "Loading..."}</p></main>
  const name = (id: string) => data.people.find((p) => p.id === id)?.name ?? "(deleted account)"
  const live = data.schedule.filter((d) => !d.cancelled)

  if (!data.isAdmin) {
    const upcoming = live.filter((d) => d.date >= data.today)
    const attended = data.checkins.filter((c) => live.some((d) => d.date === c.date) || !data.schedule.some((d) => d.date === c.date)).sort((a, b) => (a.date < b.date ? 1 : -1))
    return (
      <main className="dash-main">
        <div className="page-title"><div><h1>Attendance</h1><p>Classes you attended, and absences you send ahead of time.</p></div></div>
        {error && <p className="form-error">{error}</p>}
        <form className="panel form-row" onSubmit={async (e) => { e.preventDefault(); if (await act({ action: "absence", date, reason })) { setReason(""); setDate("") } }}>
          <div className="field"><label htmlFor="ab-date">Class you&apos;ll miss</label>
            <select id="ab-date" className="input" required value={date} onChange={(e) => setDate(e.target.value)}>
              <option value="">Pick a class</option>
              {upcoming.map((d) => <option key={d.id} value={d.date}>{fmtDate(d.date)}{d.title ? ` · ${d.title}` : ""}</option>)}
            </select>
          </div>
          <div className="field grow"><label htmlFor="ab-why">Reason</label><input id="ab-why" className="input" required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
          <button className="btn btn-green btn-inline" type="submit" disabled={busy}>Send absence</button>
        </form>
        {data.absences.length > 0 && (
          <div className="panel table-wrap">
            <table className="table">
              <thead><tr><th>Absence</th><th>Reason</th><th>Status</th><th /></tr></thead>
              <tbody>
                {[...data.absences].sort((a, b) => (a.date < b.date ? 1 : -1)).map((a) => (
                  <tr key={a.id}>
                    <td>{fmtDate(a.date)}</td><td>{a.reason}</td><td><Pill tone={TONE[a.status]}>{a.status}</Pill></td>
                    <td className="right">{a.status === "pending" && <button className="link-btn danger" disabled={busy} onClick={() => act({ action: "cancel-absence", id: a.id })}>Cancel</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <h2 className="label-caps" style={{ marginTop: "1.5rem" }}>Attended ({attended.length})</h2>
        <div className="panel table-wrap">
          <table className="table">
            <thead><tr><th>Date</th><th>Class</th></tr></thead>
            <tbody>
              {attended.length === 0 && <tr><td colSpan={2} className="muted center">No check-ins yet.</td></tr>}
              {attended.map((c) => <tr key={c.id}><td>{fmtDate(c.date)}</td><td>{data.schedule.find((d) => d.date === c.date)?.title || "Class"}</td></tr>)}
            </tbody>
          </table>
        </div>
      </main>
    )
  }

  const started = [...live].filter((d) => d.date <= data.today).sort((a, b) => (a.date < b.date ? 1 : -1))
  const day = date || started[0]?.date || ""
  const here = new Set(data.checkins.filter((c) => c.date === day).map((c) => c.userId))
  const waiting = data.absences.filter((a) => a.status === "pending").sort((a, b) => (a.date < b.date ? -1 : 1))
  return (
    <main className="dash-main">
      <div className="page-title"><div><h1>Attendance</h1><p>Tick who came. Each check-in records {SESSION_MINUTES / 60} service hours.</p></div></div>
      {error && <p className="form-error">{error}</p>}
      {waiting.length > 0 && (
        <>
          <h2 className="label-caps">Absences to review</h2>
          <div className="panel table-wrap">
            <table className="table">
              <thead><tr><th>Volunteer</th><th>Class</th><th>Reason</th><th /></tr></thead>
              <tbody>
                {waiting.map((a) => (
                  <tr key={a.id}>
                    <td>{name(a.userId)}</td><td>{fmtDate(a.date)}</td><td>{a.reason}</td>
                    <td className="right">
                      <button className="link-btn" disabled={busy} onClick={() => act({ action: "decide-absence", id: a.id, status: "approved" })}>Approve</button>
                      <button className="link-btn danger" disabled={busy} onClick={() => act({ action: "decide-absence", id: a.id, status: "denied" })}>Deny</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {started.length === 0 ? <div className="empty-note"><span>No class has started yet. Add class dates on the Schedule.</span></div> : (
        <>
          <div className="field" style={{ maxWidth: "24rem", margin: "1.25rem 0 .75rem" }}>
            <label htmlFor="at-day">Class</label>
            <select id="at-day" className="input" value={day} onChange={(e) => setDate(e.target.value)}>
              {started.map((d) => <option key={d.id} value={d.date}>{fmtDate(d.date)}{d.title ? ` · ${d.title}` : ""}</option>)}
            </select>
          </div>
          <div className="panel table-wrap">
            <table className="table">
              <thead><tr><th>Volunteer</th><th>Present</th><th>Absence sent</th></tr></thead>
              <tbody>
                {data.people.length === 0 && <tr><td colSpan={3} className="muted center">No volunteer accounts yet.</td></tr>}
                {data.people.map((p) => {
                  const away = data.absences.find((a) => a.userId === p.id && a.date === day)
                  return (
                    <tr key={p.id}>
                      <td>{p.name}</td>
                      <td><input type="checkbox" aria-label={`${p.name} was present`} checked={here.has(p.id)} disabled={busy} onChange={(e) => act({ action: "checkin", userId: p.id, date: day, present: e.target.checked })} /></td>
                      <td>{away ? <>{away.reason} <Pill tone={TONE[away.status]}>{away.status}</Pill></> : <span className="muted">—</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      <SignInList />
    </main>
  )
}
