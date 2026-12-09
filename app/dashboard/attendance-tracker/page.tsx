"use client"

import { useSearchParams } from "next/navigation"
import { Suspense, useEffect, useMemo, useState } from "react"
import Modal from "@/components/Modal"
import ClearReviewed from "@/components/ClearReviewed"
import RetentionNote from "@/components/RetentionNote"
import SemesterPanels from "@/components/SemesterPanels"
import { saveAttendancePdf } from "@/lib/attendanceRender"
import { Pill } from "@/components/StatusPill"
import { DayStatus, Now, attStats, byMonth, daysFor, fmtDate, groupDaysBySemester, semesterOf } from "@/lib/service"
import { RequestStatus } from "@/lib/types"
import { ServicePayload, useRunner, useService } from "@/lib/useService"

type Act = (body: Record<string, unknown>) => Promise<{ proposed?: boolean }>

const REQ_TONE: Record<RequestStatus, string> = { pending: "amber", approved: "green", denied: "red" }
const REQ_LABEL: Record<RequestStatus, string> = { pending: "Waiting for review", approved: "Approved", denied: "Denied" }
const DAY_TONE: Record<DayStatus["status"], string> = { present: "green", absent: "red", none: "gray" }
const DAY_LABEL: Record<DayStatus["status"], string> = { present: "Present", absent: "Absent", none: "No record" }

export default function AttendanceTrackerPage() {
  return <Suspense fallback={<main className="dash-main"><p className="muted">Loading...</p></main>}><AttendanceInner /></Suspense>
}

function AttendanceInner() {
  const { data, error, now, act, load, refreshing } = useService()
  if (!data) return <main className="dash-main"><p className="muted">{error || "Loading..."}</p></main>
  const props = { data, now, act, load, refreshing }
  if (data.isAdmin) return <AdminAttendance {...props} />
  if (data.canManageAtt) return <LeadAttendance {...props} />
  return <MyAttendance {...props} />
}

/** A Senior Lead is a volunteer too: their own record, plus a "Manage" view for everyone else (never themselves). */
function LeadAttendance(props: { data: ServicePayload; now: Now; act: Act; load: () => void; refreshing: boolean }) {
  const [mode, setMode] = useState<"mine" | "manage">("mine")
  const wantTab = useSearchParams().get("tab") // the bell links here with ?tab=requests
  useEffect(() => { if (wantTab) setMode("manage") }, [wantTab])
  const bar = (
    <div className="tabs" role="tablist" aria-label="View">
      <button role="tab" aria-selected={mode === "mine"} className={`tab${mode === "mine" ? " active" : ""}`} onClick={() => setMode("mine")}>My attendance</button>
      <button role="tab" aria-selected={mode === "manage"} className={`tab${mode === "manage" ? " active" : ""}`} onClick={() => setMode("manage")}>Manage volunteers</button>
    </div>
  )
  const { data } = props
  // Their own record is changed only by an admin, so it's left out of the manage view.
  const others: ServicePayload = { ...data, people: data.people.filter((p) => p.id !== data.meId), service: { ...data.service, attRequests: data.service.attRequests.filter((r) => r.userId !== data.meId) } }
  return mode === "mine" ? <MyAttendance {...props} modeBar={bar} /> : <AdminAttendance {...props} data={others} modeBar={bar} />
}

function Head({ title, sub, refreshing, load, children }: { title: string; sub: string; refreshing: boolean; load: () => void; children?: React.ReactNode }) {
  return (
    <div className="page-title">
      <div><h1>{title}</h1><p>{sub}</p></div>
      <div className="btn-row">{children}<button className="btn btn-outline" onClick={load} disabled={refreshing}>{refreshing ? "Refreshing..." : "Refresh"}</button></div>
    </div>
  )
}

const personDays = (data: ServicePayload, userId: string, now: Now) =>
  daysFor(userId, data.attendance, data.sessions, data.service.attOverrides, data.schedule, now.date)

// ============================ chart ============================

/** Present / absent per month. Column = one month; the % above it is present ÷ (present + absent). */
function MonthChart({ days }: { days: DayStatus[] }) {
  const months = useMemo(() => byMonth(days), [days])
  const [hover, setHover] = useState<number | null>(null)
  // Drawn at the real width of its box, so the text stays readable on a phone instead of shrinking with the picture.
  const [box, setBox] = useState<HTMLElement | null>(null)
  const [width, setWidth] = useState(640)
  useEffect(() => {
    if (!box) return
    const measure = () => setWidth(Math.max(280, Math.round(box.clientWidth)))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(box)
    return () => ro.disconnect()
  }, [box])
  if (months.length === 0) return <div className="empty-note"><span>No attendance recorded yet, so there&apos;s nothing to graph.</span></div>

  const W = width, H = 230, L = 34, R = 10, T = 22, B = 30
  const max = Math.max(4, ...months.map((m) => m.present + m.absent))
  const step = (W - L - R) / months.length
  const bw = Math.min(56, step * 0.6)
  const y = (v: number) => T + (H - T - B) * (1 - v / max)
  const ticks = [0, Math.round(max / 2), max]
  const h = hover === null ? null : months[hover]

  return (
    <figure className="chart" aria-label="Attendance by month" ref={setBox}>
      <div className="chart-legend" aria-hidden="true">
        <span><i className="sw present" /> Present</span><span><i className="sw absent" /> Absent</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={months.map((m) => `${m.label}: ${m.present} present, ${m.absent} absent`).join(". ")}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className={t === 0 ? "ax" : "grid"} />
            <text x={L - 6} y={y(t) + 4} textAnchor="end" className="tick">{t}</text>
          </g>
        ))}
        {months.map((m, i) => {
          const x = L + step * i + (step - bw) / 2
          const total = m.present + m.absent
          const parts = [{ v: m.present, c: "present" }, { v: m.absent, c: "absent" }]
          let acc = 0
          const pct = m.present + m.absent ? Math.round((m.present / (m.present + m.absent)) * 100) : null
          return (
            <g key={m.month}>
              {parts.filter((p) => p.v > 0).map((p) => {
                const y1 = y(acc + p.v), y0 = y(acc)
                acc += p.v
                return <rect key={p.c} x={x} y={y1} width={bw} height={Math.max(0, y0 - y1 - 1)} rx={3} className={`bar ${p.c}`} />
              })}
              {pct !== null && <text x={x + bw / 2} y={y(total) - 6} textAnchor="middle" className="val">{pct}%</text>}
              <text x={x + bw / 2} y={H - 10} textAnchor="middle" className="tick">{m.label}</text>
              <rect x={L + step * i} y={T} width={step} height={H - T - B + 20} fill="transparent" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0} aria-label={`${m.label}: ${m.present} present, ${m.absent} absent`} />
            </g>
          )
        })}
      </svg>
      <figcaption className="muted chart-cap">
        {h ? `${h.label}: ${h.present} present, ${h.absent} absent` : "Hover or tab over a month for the numbers. The % above a column is present days out of present + absent."}
      </figcaption>
    </figure>
  )
}

// ============================ one person's tracker (volunteer view, and admin drill-down) ============================

function PersonView({ data, userId, now, act, admin }: { data: ServicePayload; userId: string; now: Now; act: Act; admin: boolean }) {
  const days = useMemo(() => personDays(data, userId, now), [data, userId, now])
  const stats = useMemo(() => attStats(days), [days])
  const [asking, setAsking] = useState<string | null>(null) // a date, or "" for "pick one"
  const [showAll, setShowAll] = useState(false)
  const { run, busy, err } = useRunner(act)
  const reqs = data.service.attRequests.filter((r) => r.userId === userId).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  const pendingDates = new Set(reqs.filter((r) => r.status === "pending").map((r) => r.date))
  const shown = showAll ? days : days.filter((d) => d.status !== "none" || d.scheduled)
  const person = data.people.find((p) => p.id === userId)
  const [exporting, setExporting] = useState(false)
  const [exportErr, setExportErr] = useState("")
  async function exportPdf() {
    setExporting(true); setExportErr("")
    try { await saveAttendancePdf({ name: person?.name ?? "Attendance", role: person?.role ?? "" }, days) } catch (e) { setExportErr((e as Error).message || "Couldn't make the PDF.") } finally { setExporting(false) }
  }

  const renderDays = (ds: DayStatus[]) => (
        <table className="table">
          <thead><tr><th>Date</th><th>Class</th><th>Status</th><th>From</th><th /></tr></thead>
          <tbody>
            {ds.map((d) => (
              <tr key={d.date}>
                <td>{fmtDate(d.date)}</td>
                <td>{d.title || (d.scheduled ? "Class day" : <span className="muted">—</span>)}</td>
                <td><Pill tone={DAY_TONE[d.status]}>{DAY_LABEL[d.status]}</Pill></td>
                <td className="muted">{d.source === "sheet" ? "Spreadsheet" : d.source === "admin" ? "Admin" : "—"}</td>
                <td className="right">
                  {admin ? (
                    <span className="btn-row" style={{ justifyContent: "flex-end" }}>
                      {d.source === "admin" ? (
                        // An admin already decided this day: the only option left is to undo it (back to the spreadsheet).
                        <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => run({ action: "set-attendance", userId, date: d.date, status: "clear" })}>Revert</button>
                      ) : (
                        <>
                          {(["present", "absent"] as const).filter((st) => st !== d.status).map((st) => (
                            <button key={st} className="btn btn-outline btn-sm" disabled={busy} onClick={() => run({ action: "set-attendance", userId, date: d.date, status: st })}>{DAY_LABEL[st]}</button>
                          ))}
                          {d.status !== "none" && <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => run({ action: "set-attendance", userId, date: d.date, status: "none" })}>Remove day</button>}
                        </>
                      )}
                    </span>
                  ) : pendingDates.has(d.date) ? <Pill tone="amber">Request pending</Pill>
                    : <button className="btn btn-outline btn-sm" onClick={() => setAsking(d.date)}>Request change</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
  )

  return (
    <>
      <div className="stat-grid" style={{ marginBottom: "1.5rem" }}>
        <div className="stat green"><div className="stat-value">{stats.percent === null ? "—" : `${stats.percent}%`}</div><div className="stat-label">Attendance</div></div>
        <div className="stat"><div className="stat-value">{stats.present}</div><div className="stat-label">Days present</div></div>
        <div className="stat purple"><div className="stat-value">{stats.absent}</div><div className="stat-label">Days absent</div></div>
      </div>

      <section className="panel setting"><h2>By month</h2><MonthChart days={days} /></section>

      {err && <div className="notice warn">{err}</div>}
      {exportErr && <div className="notice warn">{exportErr}</div>}

      <div className="toolbar">
        <h2 style={{ margin: 0, fontSize: "1.2rem" }}>Days</h2>
        <div className="btn-row">
          <button className="btn btn-outline btn-sm" onClick={exportPdf} disabled={exporting || days.every((d) => d.status === "none")}>{exporting ? "Preparing..." : "Export PDF"}</button>
          <button className="btn btn-outline btn-sm" onClick={() => setShowAll((v) => !v)}>{showAll ? "Only class days" : "Show every day"}</button>
          {!admin && <button className="btn btn-green btn-sm" onClick={() => setAsking("")}>Request a change</button>}
        </div>
      </div>
      <SemesterPanels nowDate={now.date} empty="No class days yet." sections={groupDaysBySemester(shown).map((g) => ({
        key: g.semester.key, label: g.semester.label, entries: g.days.length,
        summary: `${g.stats.percent === null ? "n/a" : g.stats.percent + "%"} · ${g.stats.present} present · ${g.stats.absent} absent`,
        body: renderDays(g.days),
      }))} />

      {reqs.length > 0 && (
        <>
          <h2 style={{ margin: "1.75rem 0 .75rem", fontSize: "1.2rem" }}>{admin ? "Their requests" : "Your requests"}</h2>
          <div className="panel table-wrap">
            <table className="table">
              <thead><tr><th>Day</th><th>Asked for</th><th>Why</th><th>Answer</th><th /></tr></thead>
              <tbody>
                {reqs.map((r) => (
                  <tr key={r.id}>
                    <td>{fmtDate(r.date)}</td>
                    <td><Pill tone={DAY_TONE[r.wanted]}>{DAY_LABEL[r.wanted]}</Pill></td>
                    <td>{r.reason}</td>
                    <td><Pill tone={REQ_TONE[r.status]}>{REQ_LABEL[r.status]}</Pill>{r.adminNote && <div className="muted" style={{ fontSize: ".82rem" }}>Admin note: {r.adminNote}</div>}</td>
                    <td className="right">{!admin && r.status === "pending" && <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => run({ action: "cancel-request", kind: "attendance", id: r.id })}>Cancel</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <RetentionNote />
        </>
      )}

      {asking !== null && <ChangeModal now={now} days={days} date={asking} act={act} onClose={() => setAsking(null)} />}
    </>
  )
}

function ChangeModal({ now, days, date: initial, act, onClose }: { now: Now; days: DayStatus[]; date: string; act: Act; onClose: () => void }) {
  const [date, setDate] = useState(initial || now.date)
  const current = days.find((d) => d.date === date)?.status ?? "none"
  const [wanted, setWanted] = useState<"present" | "absent">(current === "present" ? "absent" : "present")
  const [reason, setReason] = useState("")
  const { run, busy, err } = useRunner(act)
  return (
    <Modal title="Request an attendance change" onClose={onClose}>
      <p className="muted" style={{ margin: 0 }}>The spreadsheet is the record. If it&apos;s wrong, tell us why and a Senior Lead or admin will review it.</p>
      {err && <div className="notice warn" style={{ margin: 0 }}>{err}</div>}
      <form style={{ display: "contents" }} onSubmit={async (e) => { e.preventDefault(); if (await run({ action: "request-attendance", date, wanted, reason })) onClose() }}>
        <div className="field"><label htmlFor="cm-date">Day</label><input id="cm-date" type="date" className="input" required max={now.date} value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <p className="muted" style={{ margin: 0 }}>Right now: <strong>{DAY_LABEL[current]}</strong></p>
        <div className="field"><label htmlFor="cm-want">Change it to</label>
          <select id="cm-want" className="input" value={wanted} onChange={(e) => setWanted(e.target.value as "present" | "absent")}><option value="present">Present</option><option value="absent">Absent</option></select>
        </div>
        <div className="field"><label htmlFor="cm-why">Why? (required)</label><textarea id="cm-why" className="input" rows={3} required minLength={5} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
          <button className="btn btn-green" type="submit" disabled={busy}>{busy ? "Sending..." : "Send request"}</button>
        </div>
      </form>
    </Modal>
  )
}

// ============================ volunteer ============================

function MyAttendance({ data, now, act, load, refreshing, modeBar }: { data: ServicePayload; now: Now; act: Act; load: () => void; refreshing: boolean; modeBar?: React.ReactNode }) {
  return (
    <main className="dash-main">
      <Head title="My Attendance" sub="Your attendance, read from the spreadsheet." refreshing={refreshing} load={load} />
      {modeBar}
      {data.isAdmin && !data.sheet.connected && <div className="notice warn">{data.sheet.message}</div>}
      <PersonView data={data} userId={data.meId} now={now} act={act} admin={false} />
    </main>
  )
}

// ============================ admin ============================

function AdminAttendance({ data, now, act, load, refreshing, modeBar }: { data: ServicePayload; now: Now; act: Act; load: () => void; refreshing: boolean; modeBar?: React.ReactNode }) {
  const [tab, setTab] = useState<"team" | "requests" | "low">("team")
  const wantTab = useSearchParams().get("tab")
  useEffect(() => { if (wantTab === "team" || wantTab === "requests" || wantTab === "low") setTab(wantTab) }, [wantTab])
  const [who, setWho] = useState<string | null>(null)
  const pending = data.service.attRequests.filter((r) => r.status === "pending").length
  const person = data.people.find((p) => p.id === who)
  const lowCount = data.service.attAlerts.filter((a) => !a.dismissed).length
  const rows = useMemo(() => data.people.map((p) => ({ ...p, stats: attStats(personDays(data, p.id, now)) })), [data, now])

  return (
    <main className="dash-main">
      <Head title="Attendance Tracker" sub="Spreadsheet attendance for every volunteer. Your changes always win." refreshing={refreshing} load={load}>
        {person && <button className="btn btn-outline" onClick={() => setWho(null)}>← Everyone</button>}
      </Head>
      {modeBar}
      {data.isAdmin && !data.sheet.connected && <div className="notice warn">{data.sheet.message}</div>}

      {person ? (
        <>
          <h2 style={{ marginTop: 0 }}>{person.name} <span className="chip">{person.role}</span></h2>
          <PersonView data={data} userId={person.id} now={now} act={act} admin />
        </>
      ) : (
        <>
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === "team"} className={`tab${tab === "team" ? " active" : ""}`} onClick={() => setTab("team")}>Volunteers</button>
            <button role="tab" aria-selected={tab === "requests"} className={`tab${tab === "requests" ? " active" : ""}`} onClick={() => setTab("requests")}>Volunteer requests{pending > 0 && <span className="pill amber">{pending}</span>}</button>
            {data.isAdmin && <button role="tab" aria-selected={tab === "low"} className={`tab${tab === "low" ? " active" : ""}`} onClick={() => setTab("low")}>Low attendance{lowCount > 0 && <span className="pill amber">{lowCount}</span>}</button>}
          </div>
          {tab === "team" && (
            <div className="panel table-wrap">
              <table className="table">
                <thead><tr><th>Volunteer</th><th>Role</th><th>Attendance</th><th>Present</th><th>Absent</th><th /></tr></thead>
                <tbody>
                  {rows.length === 0 && <tr><td colSpan={6} className="muted center">No volunteer accounts yet.</td></tr>}
                  {rows.map((p) => (
                    <tr key={p.id}>
                      <td>{p.name}</td><td><span className="chip">{p.role}</span></td>
                      <td>{p.stats.percent === null ? <span className="muted">—</span> : <strong>{p.stats.percent}%</strong>}</td>
                      <td>{p.stats.present}</td><td>{p.stats.absent}</td>
                      <td className="right"><button className="btn btn-outline btn-sm" onClick={() => setWho(p.id)}>Open</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {tab === "requests" && <AttRequests data={data} act={act} onOpen={setWho} />}
          {tab === "low" && data.isAdmin && <LowAttendance data={data} now={now} act={act} onOpen={setWho} />}
        </>
      )}
    </main>
  )
}

function AttRequests({ data, act, onOpen }: { data: ServicePayload; act: Act; onOpen: (id: string) => void }) {
  const [showDecided, setShowDecided] = useState(false)
  const all = [...data.service.attRequests].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  const pending = all.filter((r) => r.status === "pending")
  const decided = all.filter((r) => r.status !== "pending")
  const { run, busy } = useRunner(act)
  return (
    <>
      <RetentionNote />
      {pending.length === 0 && <div className="empty-note"><span>No volunteer requests waiting.</span></div>}
      <div className="req-list">{pending.map((r) => <AttCard key={r.id} r={r} data={data} act={act} onOpen={onOpen} />)}</div>
      {decided.length > 0 && (
        <>
          <div className="btn-row" style={{ margin: "1.25rem 0 .5rem" }}>
            <button className="btn btn-outline btn-sm" onClick={() => setShowDecided((v) => !v)}>{showDecided ? "Hide" : "Show"} reviewed requests ({decided.length})</button>
            {data.isAdmin && <ClearReviewed count={decided.length} what={decided.length === 1 ? "volunteer request" : "volunteer requests"} busy={busy} onClear={() => run({ action: "clear-reviewed", kind: "attendance" })} />}
          </div>
          {showDecided && <div className="req-list">{decided.map((r) => <AttCard key={r.id} r={r} data={data} act={act} onOpen={onOpen} />)}</div>}
        </>
      )}
    </>
  )
}

function AttCard({ r, data, act, onOpen }: { r: ServicePayload["service"]["attRequests"][number]; data: ServicePayload; act: Act; onOpen: (id: string) => void }) {
  const [note, setNote] = useState(r.adminNote)
  const { run, busy, err } = useRunner(act)
  const name = data.people.find((p) => p.id === r.userId)?.name ?? "Unknown"
  const now = useMemo(() => ({ date: "9999-12-31", minutes: 0 }), [])
  const current = personDays(data, r.userId, now).find((d) => d.date === r.date)?.status ?? "none"
  return (
    <div className="panel req-card">
      <div className="req-top">
        <div><Pill tone="gray">Volunteer request</Pill> <strong>{name}</strong> <span className="muted">· {fmtDate(r.date)} · now <strong>{DAY_LABEL[current]}</strong>, asking for </span><Pill tone={DAY_TONE[r.wanted]}>{DAY_LABEL[r.wanted]}</Pill></div>
        <Pill tone={REQ_TONE[r.status]}>{REQ_LABEL[r.status]}</Pill>
      </div>
      <p style={{ margin: ".5rem 0" }}>{r.reason}</p>
      {err && <div className="notice warn" style={{ margin: 0 }}>{err}</div>}
      {r.status === "pending" ? (
        <div className="adjust-form">
          <div className="field grow"><label htmlFor={`an-${r.id}`}>Note to volunteer (optional)</label><input id={`an-${r.id}`} className="input" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <button className="btn btn-green" disabled={busy} onClick={() => run({ action: "decide-attendance", id: r.id, decision: "approve", adminNote: note })}>Approve</button>
          <button className="btn btn-danger" disabled={busy} onClick={() => run({ action: "decide-attendance", id: r.id, decision: "deny", adminNote: note })}>Deny</button>
          <button className="btn btn-outline" onClick={() => onOpen(r.userId)}>Open their record</button>
        </div>
      ) : (
        <div className="btn-row">{r.adminNote && <span className="muted">Note: {r.adminNote}</span>}<span className="muted" style={{ fontSize: ".82rem" }}>by {r.decidedByName}</span></div>
      )}
    </div>
  )
}

/** Admin only: tell me when someone's attendance for a finished semester is below a percent I choose. Nothing is checked until the semester is over. */
function LowAttendance({ data, now, act, onOpen }: { data: ServicePayload; now: Now; act: Act; onOpen: (id: string) => void }) {
  const cfg = data.service.attSettings
  const [enabled, setEnabled] = useState(cfg.alertEnabled)
  const [below, setBelow] = useState(String(cfg.alertBelow))
  const [saved, setSaved] = useState(false)
  const { run, busy, err } = useRunner(act)
  const name = (id: string) => data.people.find((p) => p.id === id)?.name ?? "(deleted account)"
  const alerts = [...data.service.attAlerts].sort((a, b) => (a.at < b.at ? 1 : -1))
  const open = alerts.filter((a) => !a.dismissed)

  // The semester ends with its last NextGen meeting on the schedule; the check runs the day after.
  const cur = semesterOf(now.date)
  const end = data.schedule.map((d) => d.date).filter((d) => semesterOf(d).key === cur.key).sort().pop()

  return (
    <>
      <section className="panel setting">
        <h2>Low attendance alerts</h2>
        <p className="muted" style={{ margin: 0 }}>
          Get an alert when someone finishes a semester with attendance below a percent you choose. Nothing is checked or sent before the semester is over: it ends with the last NextGen meeting on the schedule, and the check runs the day after.
          {end ? (end >= now.date ? ` ${cur.label} ends with the meeting on ${fmtDate(end)}.` : ` The last ${cur.label} meeting on the schedule was ${fmtDate(end)}.`) : " There are no meetings on the schedule for this semester yet."}
        </p>
        {err && <div className="notice warn" style={{ margin: 0 }}>{err}</div>}
        {saved && <div className="notice" style={{ margin: 0 }}>Saved.</div>}
        <form className="adjust-form" onSubmit={async (e) => { e.preventDefault(); setSaved(false); if (await run({ action: "set-att-alert", enabled, below: Number(below) })) setSaved(true) }}>
          <label className="check-line" style={{ alignSelf: "center" }}><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Alert me</label>
          <div className="field"><label htmlFor="low-pct">When attendance ends below (%)</label><input id="low-pct" type="number" className="input" min="1" max="100" step="1" required value={below} onChange={(e) => setBelow(e.target.value)} /></div>
          <button className="btn btn-green" type="submit" disabled={busy}>Save</button>
        </form>
      </section>

      <h2 style={{ margin: "1.5rem 0 .75rem", fontSize: "1.2rem" }}>Alerts</h2>
      {alerts.length === 0 && <div className="empty-note"><span>No alerts yet. They appear here, and in your notifications under Other, after a semester ends.</span></div>}
      <div className="req-list">
        {alerts.map((a) => (
          <div key={a.id} className="panel req-card">
            <div className="req-top">
              <div><strong>{name(a.userId)}</strong> <span className="muted">· {a.semesterLabel}: <strong>{a.percent}%</strong> (below {a.below}%)</span></div>
              {a.dismissed ? <Pill tone="gray">Dismissed</Pill> : <Pill tone="amber">New</Pill>}
            </div>
            <div className="btn-row" style={{ marginTop: ".6rem" }}>
              <button className="btn btn-outline btn-sm" onClick={() => onOpen(a.userId)}>Open their record</button>
              {!a.dismissed && <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => run({ action: "dismiss-att-alert", id: a.id })}>Dismiss</button>}
            </div>
          </div>
        ))}
      </div>
      {open.length > 1 && <div className="btn-row" style={{ marginTop: ".75rem" }}><button className="btn btn-outline btn-sm" disabled={busy} onClick={() => run({ action: "dismiss-att-alert", id: "all" })}>Dismiss all</button></div>}
    </>
  )
}
