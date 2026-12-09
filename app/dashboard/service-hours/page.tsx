"use client"

import { useSearchParams } from "next/navigation"
import { Suspense, useEffect, useMemo, useState } from "react"
import Modal from "@/components/Modal"
import ProposalsList from "@/components/ProposalsList"
import RetentionNote from "@/components/RetentionNote"
import { Pill } from "@/components/StatusPill"
import { HoursLine, Now, fmtDate, fmtHM, fmtHours, fmtTime, hoursFor, lineMinutes, minToTime, toMin } from "@/lib/service"
import { RequestStatus } from "@/lib/types"
import { ServicePayload, useRunner, useService } from "@/lib/useService"

type Act = (body: Record<string, unknown>) => Promise<{ proposed?: boolean }>

const STATUS_TONE: Record<RequestStatus, string> = { pending: "amber", approved: "green", denied: "red" }
const STATUS_LABEL: Record<RequestStatus, string> = { pending: "Waiting for review", approved: "Approved", denied: "Denied" }

export default function ServiceHoursPage() {
  return <Suspense fallback={<main className="dash-main"><p className="muted">Loading...</p></main>}><ServiceHoursInner /></Suspense>
}

function ServiceHoursInner() {
  const { data, error, now, act, load, refreshing } = useService()
  if (!data) return <main className="dash-main"><p className="muted">{error || "Loading..."}</p></main>
  const props = { data, now, act, load, refreshing }
  if (data.isAdmin) return <AdminHours {...props} />
  if (data.canManageHours) return <LeadHours {...props} />
  return <MyHours {...props} />
}

/** A Senior Lead is a volunteer too: their own hours, plus a "Manage" view whose changes go to an admin first. */
function LeadHours(props: { data: ServicePayload; now: Now; act: Act; load: () => void; refreshing: boolean }) {
  const [mode, setMode] = useState<"mine" | "manage">("mine")
  const wantTab = useSearchParams().get("tab") // the bell links here with ?tab=requests
  useEffect(() => { if (wantTab) setMode("manage") }, [wantTab])
  const bar = (
    <div className="tabs" role="tablist" aria-label="View">
      <button role="tab" aria-selected={mode === "mine"} className={`tab${mode === "mine" ? " active" : ""}`} onClick={() => setMode("mine")}>My hours</button>
      <button role="tab" aria-selected={mode === "manage"} className={`tab${mode === "manage" ? " active" : ""}`} onClick={() => setMode("manage")}>Manage volunteers</button>
    </div>
  )
  return mode === "mine" ? <MyHours {...props} modeBar={bar} /> : <AdminHours {...props} lead modeBar={bar} />
}

function SheetNotice({ data }: { data: ServicePayload }) {
  if (data.sheet.connected) return null
  return <div className="notice warn">{data.sheet.message} Hours that come from the sheet will show up once it is connected.</div>
}

function Head({ title, sub, refreshing, load, children }: { title: string; sub: string; refreshing: boolean; load: () => void; children?: React.ReactNode }) {
  return (
    <div className="page-title">
      <div><h1>{title}</h1><p>{sub}</p></div>
      <div className="btn-row">
        {children}
        <button className="btn btn-outline" onClick={load} disabled={refreshing}>{refreshing ? "Refreshing..." : "Refresh"}</button>
      </div>
    </div>
  )
}

/** The little tags that explain why a session counts the way it does. */
function SessionTags({ line }: { line: Extract<HoursLine, { kind: "session" }> }) {
  const c = line.calc
  return (
    <>
      {c.live && <Pill tone="green">Counting now</Pill>}
      {c.noSignOut && <Pill tone="orange">No sign-out</Pill>}
      {c.capped && <Pill tone="blue">Cut off at {fmtTime(c.endTime)}</Pill>}
      {c.voided && <Pill tone="gray">Removed by admin</Pill>}
      {c.edited && <Pill tone="purple">Set by admin</Pill>}
    </>
  )
}

const sessionTime = (l: Extract<HoursLine, { kind: "session" }>) =>
  `${fmtTime(l.session.signIn)} – ${l.session.signOut ? fmtTime(l.session.signOut) : l.calc.live ? "now" : l.calc.endTime ? fmtTime(l.calc.endTime) : "?"}`

// ============================ volunteer view ============================

function MyHours({ data, now, act, load, refreshing, modeBar }: { data: ServicePayload; now: Now; act: Act; load: () => void; refreshing: boolean; modeBar?: React.ReactNode }) {
  const { lines, totalMin, liveSession } = useMemo(() => hoursFor(data.meId, data.sessions, data.service, now), [data, now])
  const [asking, setAsking] = useState(false)
  const [noteFor, setNoteFor] = useState<Extract<HoursLine, { kind: "session" }> | null>(null)
  const { run, busy } = useRunner(act)
  const monthMin = lines.filter((l) => l.date.slice(0, 7) === now.date.slice(0, 7)).reduce((t, l) => t + lineMinutes(l), 0)
  const pending = data.service.requests.filter((r) => r.status === "pending").length

  return (
    <main className="dash-main">
      <Head title="Service Hours" sub="Your volunteer hours. Signing in and out on the spreadsheet counts them for you." refreshing={refreshing} load={load}>
        <button className="btn btn-green" onClick={() => setAsking(true)}>Request missing hours</button>
      </Head>
      {modeBar}
      <SheetNotice data={data} />

      {liveSession && liveSession.kind === "session" && (
        <div className="notice live-card">
          <strong>You&apos;re signed in.</strong> Since {fmtTime(liveSession.session.signIn)} · {fmtHM(liveSession.calc.minutes)} so far. Sign out on the spreadsheet to save this session.
        </div>
      )}

      <div className="stat-grid" style={{ marginBottom: "1.5rem" }}>
        <div className="stat green"><div className="stat-value">{fmtHours(totalMin).replace(" hrs", "")}</div><div className="stat-label">Total hours</div></div>
        <div className="stat"><div className="stat-value">{fmtHours(monthMin).replace(" hrs", "")}</div><div className="stat-label">This month</div></div>
        <div className="stat purple"><div className="stat-value">{pending}</div><div className="stat-label">Requests waiting</div></div>
      </div>

      <div className="panel table-wrap">
        <table className="table">
          <thead><tr><th>Date</th><th>Time</th><th>Hours</th><th>What I did</th><th>Details</th></tr></thead>
          <tbody>
            {lines.length === 0 && <tr><td colSpan={5} className="muted center">No hours yet. They appear here after you sign in and out on the spreadsheet.</td></tr>}
            {lines.map((l) => {
              if (l.kind === "session") return (
                <tr key={l.id}>
                  <td>{fmtDate(l.date)}</td>
                  <td>{sessionTime(l)}</td>
                  <td><strong>{fmtHM(l.calc.minutes)}</strong>{l.calc.live && <span className="muted"> so far</span>}</td>
                  <td>
                    {l.note ? <span>{l.note}</span> : <span className="muted">—</span>}{" "}
                    <button className="btn btn-outline btn-sm" onClick={() => setNoteFor(l)}>{l.note ? "Edit" : "Add"}</button>
                  </td>
                  <td className="tags"><Pill tone="gray">Spreadsheet</Pill><SessionTags line={l} /></td>
                </tr>
              )
              if (l.kind === "adjust") return (
                <tr key={l.id}>
                  <td>{fmtDate(l.date)}</td><td className="muted">—</td>
                  <td><strong>{l.minutes >= 0 ? "+" : ""}{fmtHM(l.minutes)}</strong></td>
                  <td>
                    {l.entry.note || <span className="muted">—</span>}
                    {l.entry.adminDesc && <div className="admin-desc"><strong>Admin Description:</strong> {l.entry.adminDesc}</div>}
                  </td>
                  <td className="tags">{l.entry.customDay && <Pill tone="blue">Custom day</Pill>}<Pill tone="purple">{l.minutes >= 0 ? "Added" : "Subtracted"} by admin</Pill></td>
                </tr>
              )
              const r = l.request
              return (
                <tr key={l.id}>
                  <td>{fmtDate(l.date)}</td>
                  <td>{fmtTime(r.startTime)} – {fmtTime(r.endTime)}</td>
                  <td>{r.status === "approved" ? <><strong>{fmtHM(l.minutes)}</strong>{l.minutes !== r.minutes && <span className="muted"> (asked {fmtHM(r.minutes)})</span>}</> : <span className="muted">{fmtHM(r.minutes)} asked</span>}</td>
                  <td>{r.desc}{r.adminNote && <div className="muted" style={{ fontSize: ".82rem" }}>Admin note: {r.adminNote}</div>}</td>
                  <td className="tags">
                    <Pill tone="gray">Request</Pill><Pill tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Pill>
                    {r.status === "pending" && <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => run({ action: "cancel-request", kind: "hours", id: r.id })}>Cancel</button>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {lines.some((l) => l.kind === "request") && <RetentionNote hours />}

      {asking && <RequestHoursModal now={now} act={act} onClose={() => setAsking(false)} />}
      {noteFor && <NoteModal line={noteFor} act={act} onClose={() => setNoteFor(null)} />}
    </main>
  )
}

function NoteModal({ line, act, onClose }: { line: Extract<HoursLine, { kind: "session" }>; act: Act; onClose: () => void }) {
  const [note, setNote] = useState(line.note)
  const { run, busy, err } = useRunner(act)
  return (
    <Modal title="What did you do?" onClose={onClose}>
      <p className="muted" style={{ margin: 0 }}>{fmtDate(line.date)} · {sessionTime(line)}. Optional: describe your duties for this session.</p>
      {err && <div className="notice warn" style={{ margin: 0 }}>{err}</div>}
      <textarea className="input" rows={4} maxLength={1000} aria-label="Duties" placeholder="Helped students with Scratch, set up laptops…" value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="modal-actions">
        <button className="btn btn-outline" onClick={onClose}>Cancel</button>
        <button className="btn btn-green" disabled={busy} onClick={async () => { if (await run({ action: "set-note", key: line.id, note })) onClose() }}>Save</button>
      </div>
    </Modal>
  )
}

function RequestHoursModal({ now, act, onClose }: { now: Now; act: Act; onClose: () => void }) {
  const [date, setDate] = useState(now.date)
  const [start, setStart] = useState("")
  const [end, setEnd] = useState("")
  const [desc, setDesc] = useState("")
  const { run, busy, err } = useRunner(act)
  const mins = start && end ? (toMin(end) ?? 0) - (toMin(start) ?? 0) : 0
  return (
    <Modal title="Request missing hours" onClose={onClose}>
      <p className="muted" style={{ margin: 0 }}>Forgot to sign in or out? Tell us the day, the times and what you did. A Senior Lead or admin will approve, change or deny it.</p>
      {err && <div className="notice warn" style={{ margin: 0 }}>{err}</div>}
      <form style={{ display: "contents" }} onSubmit={async (e) => { e.preventDefault(); if (await run({ action: "request-hours", date, startTime: start, endTime: end, desc })) onClose() }}>
        <div className="field"><label htmlFor="rh-date">Day</label><input id="rh-date" type="date" className="input" required max={now.date} value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="row2">
          <div className="field"><label htmlFor="rh-start">Start time</label><input id="rh-start" type="time" className="input" required value={start} onChange={(e) => setStart(e.target.value)} /></div>
          <div className="field"><label htmlFor="rh-end">End time</label><input id="rh-end" type="time" className="input" required value={end} onChange={(e) => setEnd(e.target.value)} /></div>
        </div>
        {mins > 0 && <p className="muted" style={{ margin: 0 }}>That&apos;s {fmtHM(mins)}.</p>}
        <div className="field"><label htmlFor="rh-desc">What did you do? (required)</label><textarea id="rh-desc" className="input" rows={4} required minLength={5} maxLength={1000} value={desc} onChange={(e) => setDesc(e.target.value)} /></div>
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
          <button className="btn btn-green" type="submit" disabled={busy}>{busy ? "Sending..." : "Send request"}</button>
        </div>
      </form>
    </Modal>
  )
}

// ============================ admin view ============================

function AdminHours({ data, now, act, load, refreshing, lead, modeBar }: { data: ServicePayload; now: Now; act: Act; load: () => void; refreshing: boolean; lead?: boolean; modeBar?: React.ReactNode }) {
  const [tab, setTab] = useState<"people" | "requests" | "cutoffs" | "proposals">("people")
  const wantTab = useSearchParams().get("tab")
  useEffect(() => { if (wantTab === "people" || wantTab === "requests" || wantTab === "cutoffs" || wantTab === "proposals") setTab(wantTab) }, [wantTab])
  const [manage, setManage] = useState<string | null>(null)
  const [grant, setGrant] = useState(false)
  const pending = data.service.requests.filter((r) => r.status === "pending").length
  const waiting = data.service.proposals.filter((p) => p.status === "pending").length

  const rows = useMemo(() => data.people.map((p) => ({ ...p, ...hoursFor(p.id, data.sessions, data.service, now) })), [data, now])
  const stray = useMemo(() => [...new Set(data.sessions.filter((s) => !s.userId).map((s) => s.name))], [data.sessions])

  return (
    <main className="dash-main">
      <Head title="Service Hours" sub={lead ? "Everyone's hours. Your changes go to an admin for approval first." : "Everyone's hours. Your changes always win over the spreadsheet."} refreshing={refreshing} load={load}>
        <button className="btn btn-green" onClick={() => setGrant(true)}>Add custom day</button>
      </Head>
      {modeBar}
      {lead && <div className="notice">Edits to hours (adding or subtracting, custom days, changing a session, cutoff times) are sent to an admin as hours edit requests, with your reason, and only change after an admin approves. Track them under <strong>My hours edit requests</strong>. Approving or denying a volunteer&apos;s own missing-hours request (<strong>Volunteer requests</strong>) happens right away.</div>}
      <SheetNotice data={data} />
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === "people"} className={`tab${tab === "people" ? " active" : ""}`} onClick={() => setTab("people")}>Volunteers</button>
        <button role="tab" aria-selected={tab === "cutoffs"} className={`tab${tab === "cutoffs" ? " active" : ""}`} onClick={() => setTab("cutoffs")}>Cutoff times</button>
        <button role="tab" aria-selected={tab === "proposals"} className={`tab${tab === "proposals" ? " active" : ""}`} onClick={() => setTab("proposals")}>{lead ? "My hours edit requests" : "Senior Lead hours edit requests"}{waiting > 0 && <span className="pill amber">{waiting}</span>}</button>
        <button role="tab" aria-selected={tab === "requests"} className={`tab${tab === "requests" ? " active" : ""}`} onClick={() => setTab("requests")}>Volunteer requests{pending > 0 && <span className="pill amber">{pending}</span>}</button>
      </div>

      {tab === "people" && (
        <>
          {stray.length > 0 && <div className="notice warn">These names are on the spreadsheet but don&apos;t match an account, so their hours aren&apos;t counted: {stray.slice(0, 8).join(", ")}{stray.length > 8 ? ` and ${stray.length - 8} more` : ""}. Make the account name or email match the sheet.</div>}
          <div className="panel table-wrap">
            <table className="table">
              <thead><tr><th>Volunteer</th><th>Role</th><th>Total hours</th><th>Right now</th><th /></tr></thead>
              <tbody>
                {rows.length === 0 && <tr><td colSpan={5} className="muted center">No volunteer accounts yet.</td></tr>}
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    <td><span className="chip">{p.role}</span></td>
                    <td><strong>{fmtHM(p.totalMin)}</strong> <span className="muted">({fmtHours(p.totalMin)})</span></td>
                    <td>{p.liveSession ? <Pill tone="green">Signed in</Pill> : <span className="muted">—</span>}</td>
                    <td className="right"><button className="btn btn-outline btn-sm" onClick={() => setManage(p.id)}>Manage hours</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {tab === "requests" && <RequestsTab data={data} act={act} lead={lead} />}
      {tab === "cutoffs" && <CutoffsTab data={data} now={now} act={act} lead={lead} />}
      {tab === "proposals" && <ProposalsList proposals={data.service.proposals} act={act} lead={lead} />}
      {grant && <GrantModal data={data} now={now} act={act} lead={lead} onClose={() => setGrant(false)} />}
      {manage && <ManageModal data={data} now={now} act={act} userId={manage} lead={lead} onClose={() => setManage(null)} />}
    </main>
  )
}

function ManageModal({ data, now, act, userId, lead, onClose }: { data: ServicePayload; now: Now; act: Act; userId: string; lead?: boolean; onClose: () => void }) {
  const person = data.people.find((p) => p.id === userId)
  const { lines, totalMin } = useMemo(() => hoursFor(userId, data.sessions, data.service, now), [data, now, userId])
  const { run, busy, err, info, setErr } = useRunner(act)
  const [reason, setReason] = useState("")
  // A Senior Lead must say why; the reason travels with the request to the admin.
  const go = (body: Record<string, unknown>) => {
    if (lead && reason.trim().length < 5) { setErr("Write your reason for the admin first (at least a few words)."); return Promise.resolve(false) }
    return run(lead ? { ...body, reason } : body)
  }
  const [date, setDate] = useState(now.date)
  const [dir, setDir] = useState<"add" | "sub">("add")
  const [hrs, setHrs] = useState("")
  const [note, setNote] = useState("")
  const [editing, setEditing] = useState<string | null>(null)
  const [editHrs, setEditHrs] = useState("")

  async function adjust(e: React.FormEvent) {
    e.preventDefault()
    const m = Math.round(Number(hrs) * 60)
    if (!(m > 0)) return
    if (await go({ action: "adjust-hours", userId, date, minutes: dir === "add" ? m : -m, note })) { setHrs(""); setNote("") }
  }

  return (
    <Modal title={`${person?.name ?? "Volunteer"} · ${fmtHM(totalMin)}`} onClose={onClose} wide>
      {err && <div className="notice warn" style={{ margin: 0 }}>{err}</div>}
      {info && <div className="notice" style={{ margin: 0 }}>{info}</div>}
      {lead && (
        <div className="field"><label htmlFor="ad-reason">Reason for the admin (required)</label>
          <input id="ad-reason" className="input" maxLength={1000} placeholder="Why this change is needed" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
      )}
      <form onSubmit={adjust} className="adjust-form">
        <div className="field"><label htmlFor="ad-date">Date</label><input id="ad-date" type="date" className="input" required value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="field"><label htmlFor="ad-dir">Change</label>
          <select id="ad-dir" className="input" value={dir} onChange={(e) => setDir(e.target.value as "add" | "sub")}><option value="add">Add hours</option><option value="sub">Subtract hours</option></select>
        </div>
        <div className="field"><label htmlFor="ad-hrs">Hours</label><input id="ad-hrs" type="number" className="input" min="0.25" max="1000" step="0.25" required placeholder="e.g. 1.5" value={hrs} onChange={(e) => setHrs(e.target.value)} /></div>
        <div className="field grow"><label htmlFor="ad-note">Note (optional)</label><input id="ad-note" className="input" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></div>
        <button className="btn btn-green" type="submit" disabled={busy}>{lead ? "Send for approval" : "Apply"}</button>
      </form>

      <div className="table-wrap" style={{ border: "1px solid var(--border)", borderRadius: ".4rem" }}>
        <table className="table">
          <thead><tr><th>Date</th><th>What</th><th>Hours</th><th /></tr></thead>
          <tbody>
            {lines.length === 0 && <tr><td colSpan={4} className="muted center">Nothing yet.</td></tr>}
            {lines.map((l) => (
              <tr key={l.kind + l.id}>
                <td>{fmtDate(l.date)}</td>
                <td>
                  {l.kind === "session" && <><span>{sessionTime(l)}</span> <span className="tags"><SessionTags line={l} /></span>{l.note && <div className="muted" style={{ fontSize: ".82rem" }}>{l.note}</div>}</>}
                  {l.kind === "adjust" && <><Pill tone="purple">{l.entry.customDay ? "Custom day" : l.minutes >= 0 ? "Added" : "Subtracted"}</Pill> <span className="muted">{l.entry.note}</span>{l.entry.adminDesc && <div className="muted" style={{ fontSize: ".82rem" }}>Admin Description: {l.entry.adminDesc}</div>}</>}
                  {l.kind === "request" && <><Pill tone={STATUS_TONE[l.request.status]}>Request: {l.request.status}</Pill> <span className="muted">{l.request.desc}</span></>}
                </td>
                <td>
                  {editing === l.id
                    ? <input type="number" className="input" style={{ width: "6rem" }} min="0" max="24" step="0.25" aria-label="Hours" value={editHrs} onChange={(e) => setEditHrs(e.target.value)} />
                    : <strong>{fmtHM(lineMinutes(l))}</strong>}
                </td>
                <td className="right">
                  {l.kind === "session" && (editing === l.id ? (
                    <span className="btn-row" style={{ justifyContent: "flex-end" }}>
                      <button className="btn btn-green btn-sm" disabled={busy} onClick={async () => { if (await go({ action: "override-session", key: l.id, minutes: Math.round(Number(editHrs) * 60) })) setEditing(null) }}>Save</button>
                      <button className="btn btn-outline btn-sm" onClick={() => setEditing(null)}>Cancel</button>
                    </span>
                  ) : (
                    <span className="btn-row" style={{ justifyContent: "flex-end" }}>
                      <button className="btn btn-outline btn-sm" onClick={() => { setEditing(l.id); setEditHrs(String(+(l.calc.minutes / 60).toFixed(2))) }}>Set hours</button>
                      {!l.calc.voided && <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => go({ action: "override-session", key: l.id, void: true })}>Remove</button>}
                      {(l.calc.voided || l.calc.edited) && <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => go({ action: "clear-override", key: l.id })}>Use sheet</button>}
                    </span>
                  ))}
                  {l.kind === "adjust" && <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => go({ action: "delete-entry", id: l.id })}>Delete</button>}
                  {l.kind === "request" && l.request.status !== "pending" && <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => go({ action: "reopen-hours", id: l.id })}>Reopen</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="modal-actions"><button className="btn btn-outline" onClick={onClose}>Close</button></div>
    </Modal>
  )
}

function RequestsTab({ data, act, lead }: { data: ServicePayload; act: Act; lead?: boolean }) {
  const [showDecided, setShowDecided] = useState(false)
  const name = (id: string) => data.people.find((p) => p.id === id)?.name ?? "Unknown"
  const all = [...data.service.requests].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  const pending = all.filter((r) => r.status === "pending")
  const decided = all.filter((r) => r.status !== "pending")
  return (
    <>
      <RetentionNote hours />
      {pending.length === 0 && <div className="empty-note"><span>No volunteer requests waiting.</span></div>}
      <div className="req-list">{pending.map((r) => <RequestCard key={r.id} r={r} who={name(r.userId)} act={act} lead={lead} />)}</div>
      {decided.length > 0 && (
        <>
          <div className="btn-row" style={{ margin: "1.25rem 0 .5rem" }}>
            <button className="btn btn-outline btn-sm" onClick={() => setShowDecided((v) => !v)}>{showDecided ? "Hide" : "Show"} reviewed requests ({decided.length})</button>
          </div>
          {showDecided && <div className="req-list">{decided.map((r) => <RequestCard key={r.id} r={r} who={name(r.userId)} act={act} lead={lead} />)}</div>}
        </>
      )}
    </>
  )
}

function RequestCard({ r, who, act, lead }: { r: ServicePayload["service"]["requests"][number]; who: string; act: Act; lead?: boolean }) {
  const [hrs, setHrs] = useState(String(+(r.minutes / 60).toFixed(2)))
  const [note, setNote] = useState(r.adminNote)
  const { run, busy, err } = useRunner(act)
  const changed = Math.round(Number(hrs) * 60) !== r.minutes
  return (
    <div className="panel req-card">
      <div className="req-top">
        <div><Pill tone="gray">Volunteer request</Pill> <strong>{who}</strong> <span className="muted">· {fmtDate(r.date)} · {fmtTime(r.startTime)} – {fmtTime(r.endTime)} ({fmtHM(r.minutes)})</span></div>
        <Pill tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}{r.status === "approved" && r.approvedMinutes !== null && r.approvedMinutes !== r.minutes ? ` (${fmtHM(r.approvedMinutes)})` : ""}</Pill>
      </div>
      <p style={{ margin: ".5rem 0" }}>{r.desc}</p>
      {err && <div className="notice warn" style={{ margin: 0 }}>{err}</div>}
      {r.status === "pending" ? (
        <div className="adjust-form">
          <div className="field"><label htmlFor={`h-${r.id}`}>Hours to approve</label><input id={`h-${r.id}`} type="number" className="input" min="0.25" max="24" step="0.25" value={hrs} onChange={(e) => setHrs(e.target.value)} /></div>
          <div className="field grow"><label htmlFor={`n-${r.id}`}>Note to volunteer (optional)</label><input id={`n-${r.id}`} className="input" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <button className="btn btn-green" disabled={busy} onClick={() => run({ action: "decide-hours", id: r.id, decision: "approve", minutes: Math.round(Number(hrs) * 60), adminNote: note })}>{changed ? "Modify & approve" : "Approve"}</button>
          <button className="btn btn-danger" disabled={busy} onClick={() => run({ action: "decide-hours", id: r.id, decision: "deny", adminNote: note })}>Deny</button>
        </div>
      ) : (
        <div className="btn-row">
          {r.adminNote && <span className="muted">Note: {r.adminNote}</span>}
          <span className="muted" style={{ fontSize: ".82rem" }}>by {r.decidedByName}</span>
          {!lead && <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => run({ action: "reopen-hours", id: r.id })}>Reopen</button>}
        </div>
      )}
    </div>
  )
}

function CutoffsTab({ data, now, act, lead }: { data: ServicePayload; now: Now; act: Act; lead?: boolean }) {
  const [date, setDate] = useState(now.date)
  const [time, setTime] = useState("")
  const { run, busy, err, info, setErr } = useRunner(act)
  const [reason, setReason] = useState("")
  const go = (body: Record<string, unknown>) => {
    if (lead && reason.trim().length < 5) { setErr("Write your reason for the admin first (at least a few words)."); return Promise.resolve(false) }
    return run(lead ? { ...body, reason } : body)
  }
  const cutoffs = Object.entries(data.service.cutoffs).sort((a, b) => (a[0] < b[0] ? 1 : -1))
  const live = useMemo(() => data.sessions.filter((s) => !s.signOut && s.date === now.date), [data.sessions, now.date])
  return (
    <>
      <section className="panel setting">
        <h2>Set a cutoff time</h2>
        <p className="muted" style={{ margin: 0 }}>For one day, nobody earns hours after this time. Sign-outs later than the cutoff are cut back to it, and anyone who forgot to sign out stops counting at it.</p>
        {err && <div className="notice warn" style={{ margin: 0 }}>{err}</div>}
        {info && <div className="notice" style={{ margin: 0 }}>{info}</div>}
        {lead && <div className="field" style={{ maxWidth: "none" }}><label htmlFor="co-reason">Reason for the admin (required)</label><input id="co-reason" className="input" maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} /></div>}
        <form className="adjust-form" onSubmit={async (e) => { e.preventDefault(); if (await go({ action: "set-cutoff", date, time })) setTime("") }}>
          <div className="field"><label htmlFor="co-date">Day</label><input id="co-date" type="date" className="input" required value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="field"><label htmlFor="co-time">Cutoff time</label><input id="co-time" type="time" className="input" required value={time} onChange={(e) => setTime(e.target.value)} /></div>
          <button className="btn btn-green" type="submit" disabled={busy}>{lead ? "Propose cutoff" : "Set cutoff"}</button>
          {time === "" && <button type="button" className="btn btn-outline" onClick={() => setTime(minToTime(now.minutes))}>Use the time now</button>}
        </form>
        {live.length > 0 && <p className="muted" style={{ margin: 0 }}>Still signed in today: {live.map((s) => s.name).join(", ")}.</p>}
      </section>

      <div className="panel table-wrap">
        <table className="table">
          <thead><tr><th>Day</th><th>Cutoff</th><th /></tr></thead>
          <tbody>
            {cutoffs.length === 0 && <tr><td colSpan={3} className="muted center">No cutoffs set.</td></tr>}
            {cutoffs.map(([d, t]) => (
              <tr key={d}><td>{fmtDate(d)}</td><td><strong>{fmtTime(t)}</strong></td><td className="right"><button className="btn btn-danger btn-sm" disabled={busy} onClick={() => go({ action: "set-cutoff", date: d, time: "" })}>{lead ? "Propose removal" : "Remove"}</button></td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

/** "Add custom day": the same hours to everyone, to some roles, or to some people, for a reason. */
function GrantModal({ data, now, act, lead, onClose }: { data: ServicePayload; now: Now; act: Act; lead?: boolean; onClose: () => void }) {
  const [why, setWhy] = useState("")
  const [date, setDate] = useState(now.date)
  const [hours, setHours] = useState("")
  const [mode, setMode] = useState<"everyone" | "roles" | "people">("everyone")
  const [roles, setRoles] = useState<string[]>([])
  const [people, setPeople] = useState<string[]>([])
  const [q, setQ] = useState("")
  const [desc, setDesc] = useState("")
  const [reason, setReason] = useState("")
  const [sent, setSent] = useState(false)
  const { run, busy, err, info } = useRunner(act)

  const allRoles = useMemo(() => [...new Set(data.people.map((p) => p.role))].sort(), [data.people])
  const count = mode === "everyone" ? data.people.length : mode === "roles" ? data.people.filter((p) => roles.includes(p.role)).length : people.length
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const shown = q.trim() ? data.people.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase())) : data.people
  const h = Number(hours)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const ok = await run({ action: "grant-hours", why, date, hours: h, adminDesc: desc, target: { mode, roles, people }, ...(lead ? { reason } : {}) })
    if (ok) { if (lead) setSent(true); else onClose() }
  }

  return (
    <Modal title="Add custom day" onClose={onClose} wide>
      <p className="muted" style={{ margin: 0 }}>Give the same hours to everyone, to certain roles, or to certain people, for a reason.{lead ? " It is sent to an admin as a request and only counts once they approve it." : ""}</p>
      {err && <div className="notice warn" style={{ margin: 0 }}>{err}</div>}
      {sent && info && <div className="notice" style={{ margin: 0 }}>{info}</div>}
      <form style={{ display: "contents" }} onSubmit={submit}>
        <div className="adjust-form">
          <div className="field grow"><label htmlFor="cd-why">Reason (shown with the hours)</label><input id="cd-why" className="input" required maxLength={120} placeholder="Spring cleanup day" value={why} onChange={(e) => setWhy(e.target.value)} /></div>
          <div className="field"><label htmlFor="cd-date">Day</label><input id="cd-date" type="date" className="input" required max={now.date} value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="field"><label htmlFor="cd-hrs">Hours each</label><input id="cd-hrs" type="number" className="input" required min="0.25" max="24" step="0.25" placeholder="e.g. 2" value={hours} onChange={(e) => setHours(e.target.value)} /></div>
        </div>

        <fieldset className="grant-who">
          <legend>Who gets the hours</legend>
          <div className="btn-row">
            {([["everyone", "Everyone"], ["roles", "Certain roles"], ["people", "Certain people"]] as const).map(([m, label]) => (
              <label key={m} className={`theme-option${mode === m ? " on" : ""}`} style={{ cursor: "pointer", display: "inline-flex", alignItems: "center" }}>
                <input type="radio" name="cd-mode" className="sr-only" checked={mode === m} onChange={() => setMode(m)} /> {label}
              </label>
            ))}
          </div>
          {mode === "roles" && (
            <div className="check-grid">
              {allRoles.map((r) => <label key={r}><input type="checkbox" checked={roles.includes(r)} onChange={() => setRoles(toggle(roles, r))} /> {r} <span className="muted">({data.people.filter((p) => p.role === r).length})</span></label>)}
            </div>
          )}
          {mode === "people" && (
            <>
              <input className="input" aria-label="Search people" placeholder="Search by name…" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: "20rem" }} />
              <div className="check-grid scroll">
                {shown.map((p) => <label key={p.id}><input type="checkbox" checked={people.includes(p.id)} onChange={() => setPeople(toggle(people, p.id))} /> {p.name} <span className="muted">· {p.role}</span></label>)}
                {shown.length === 0 && <span className="muted">No one matches.</span>}
              </div>
            </>
          )}
          <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>
            {count === 0 ? "Nobody chosen yet." : `${count} ${count === 1 ? "person" : "people"}${h > 0 ? ` will each get ${fmtHours(Math.round(h * 60))}` : ""}.`}
          </p>
        </fieldset>

        <div className="field"><label htmlFor="cd-desc">Admin Description (required, volunteers see this)</label>
          <textarea id="cd-desc" className="input" rows={3} required minLength={5} maxLength={1000} placeholder="Why these hours were given, in a sentence or two" value={desc} onChange={(e) => setDesc(e.target.value)} />
        </div>
        {lead && <div className="field"><label htmlFor="cd-reason">Why you&apos;re asking the admin (required)</label><input id="cd-reason" className="input" required maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} /></div>}

        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>{sent ? "Close" : "Cancel"}</button>
          {!sent && <button className="btn btn-green" type="submit" disabled={busy || count === 0}>{busy ? "Saving..." : lead ? "Send request" : "Give hours"}</button>}
        </div>
      </form>
    </Modal>
  )
}
