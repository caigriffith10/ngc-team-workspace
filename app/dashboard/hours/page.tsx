"use client"

import { useCallback, useEffect, useState } from "react"
import SemesterPanels from "@/components/SemesterPanels"
import { api, send } from "@/lib/client"
import { csvCell, fmtDate, fmtHours, hoursFor, semesterOf, semestersIn, totalMinutes } from "@/lib/service"
import { ScheduleDay, ServiceData } from "@/lib/types"

type Data = ServiceData & { isAdmin: boolean; meId: string; today: string; schedule: ScheduleDay[]; people: { id: string; name: string }[]; gone?: { id: string; name: string }[] }

export default function HoursPage() {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [who, setWho] = useState("")
  const [form, setForm] = useState({ date: "", hours: "", note: "" })

  const load = useCallback(() => api<Data>("/api/attendance").then(setData).catch((e) => setError(e.message)), [])
  useEffect(() => { void load() }, [load])

  async function act(body: Record<string, unknown>) {
    setBusy(true); setError("")
    try { await api("/api/attendance", send("POST", body)); await load(); return true }
    catch (e) { setError((e as Error).message); return false }
    finally { setBusy(false) }
  }

  if (!data) return <main className="dash-main"><p className="muted">{error || "Loading..."}</p></main>
  const current = semesterOf(data.today)
  const rows = [...data.people, ...(data.gone ?? [])].map((p) => ({ ...p, lines: hoursFor(p.id, data, data.schedule) }))
  const person = rows.find((r) => r.id === (data.isAdmin ? who : data.meId))

  function exportCsv() {
    const semesters = semestersIn(rows.flatMap((r) => r.lines.map((l) => l.date)))
    const table = [
      ["Volunteer", ...semesters.map((s) => s.label), "Total hours"],
      ...rows.map((r) => [r.name, ...semesters.map((s) => totalMinutes(r.lines.filter((l) => semesterOf(l.date).key === s.key)) / 60), totalMinutes(r.lines) / 60]),
    ]
    const url = URL.createObjectURL(new Blob([table.map((row) => row.map(csvCell).join(",")).join("\r\n")], { type: "text/csv" }))
    const a = document.createElement("a")
    a.href = url; a.download = `service-hours-${data!.today}.csv`; a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <main className="dash-main">
      <div className="page-title"><div><h1>Service Hours</h1><p>Hours come from class check-ins, plus any changes an admin makes.</p></div></div>
      {error && <p className="form-error">{error}</p>}

      {data.isAdmin && (
        <>
          <div className="btn-row" style={{ marginBottom: ".75rem" }}><button className="btn btn-outline btn-sm" onClick={exportCsv} disabled={rows.length === 0}>Export everyone (spreadsheet file)</button></div>
          <div className="panel table-wrap">
            <table className="table">
              <thead><tr><th>Volunteer</th><th>{current.label}</th><th>Total</th><th /></tr></thead>
              <tbody>
                {rows.length === 0 && <tr><td colSpan={4} className="muted center">No volunteer accounts yet.</td></tr>}
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.name}</td>
                    <td>{fmtHours(totalMinutes(r.lines.filter((l) => semesterOf(l.date).key === current.key)))}</td>
                    <td><strong>{fmtHours(totalMinutes(r.lines))}</strong></td>
                    <td className="right"><button className="link-btn" onClick={() => setWho(r.id)}>Open</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {person && (
        <>
          <h2 style={{ marginTop: "1.5rem" }}>{data.isAdmin ? person.name : "Your hours"}: {fmtHours(totalMinutes(person.lines))}</h2>
          {data.isAdmin && data.people.some((p) => p.id === person.id) && (
            <form className="panel form-row" onSubmit={async (e) => { e.preventDefault(); if (await act({ action: "adjust", userId: person.id, ...form })) setForm({ date: "", hours: "", note: "" }) }}>
              <div className="field"><label htmlFor="h-date">Date</label><input id="h-date" type="date" className="input" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
              <div className="field"><label htmlFor="h-hrs">Hours (minus to subtract)</label><input id="h-hrs" type="number" step="0.25" className="input" required value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value })} /></div>
              <div className="field grow"><label htmlFor="h-note">Note</label><input id="h-note" className="input" maxLength={500} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></div>
              <button className="btn btn-green btn-inline" type="submit" disabled={busy}>Adjust hours</button>
            </form>
          )}
          <SemesterPanels nowDate={data.today} empty="No hours yet." sections={semestersIn(person.lines.map((l) => l.date)).map((s) => {
            const lines = person.lines.filter((l) => semesterOf(l.date).key === s.key)
            return {
              key: s.key, label: s.label, entries: lines.length, summary: fmtHours(totalMinutes(lines)),
              body: (
                <table className="table">
                  <thead><tr><th>Date</th><th>What</th><th>Hours</th><th /></tr></thead>
                  <tbody>
                    {lines.map((l) => (
                      <tr key={l.kind + l.id}>
                        <td>{fmtDate(l.date)}</td><td>{l.what}</td><td>{fmtHours(l.minutes)}</td>
                        <td className="right">{data.isAdmin && l.kind === "adjust" && <button className="link-btn danger" disabled={busy} onClick={() => act({ action: "delete-entry", id: l.id })}>Delete</button>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ),
            }
          })} />
        </>
      )}
    </main>
  )
}
