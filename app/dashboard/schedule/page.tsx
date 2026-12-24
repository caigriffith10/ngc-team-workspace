"use client"

import { useEffect, useMemo, useState } from "react"
import Modal from "@/components/Modal"
import ScheduleEditor from "@/components/ScheduleEditor"
import { Pill } from "@/components/StatusPill"
import { api, send } from "@/lib/client"
import { ABSENCE_URL, fmtDate, todayET } from "@/lib/service"
import Link from "next/link"
import { PublicAccount, ScheduleDay } from "@/lib/types"

const dateParts = (iso: string) => {
  const d = new Date(iso + "T12:00:00")
  return { wd: d.toLocaleDateString([], { weekday: "short" }), mo: d.toLocaleDateString([], { month: "short" }), day: d.getDate() }
}
const fmt12 = (t: string) => { if (!t) return ""; const [h, m] = t.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}` }
const timeRange = (d: ScheduleDay) => (d.startTime ? `${fmt12(d.startTime)}${d.endTime ? ` to ${fmt12(d.endTime)}` : ""}` : "")

export default function SchedulePage() {
  const [me, setMe] = useState<PublicAccount | null>(null)
  const [days, setDays] = useState<ScheduleDay[] | null>(null)
  const [tab, setTab] = useState<"schedule" | "edit">("schedule")
  const [showPast, setShowPast] = useState(false)
  const [error, setError] = useState("")
  const today = todayET()
  const [found, setFound] = useState<{ add: string[]; remove: string[]; bad: string[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const [help, setHelp] = useState(false)
  const [version, setVersion] = useState(0) // remounts the editor after an import
  const [unsaved, setUnsaved] = useState(false) // edits not saved yet

  async function fromSheet(apply?: { publish: string[]; remove: string[] }) {
    setBusy(true); setError("")
    try {
      const res = await api<{ add: string[]; remove: string[]; bad: string[]; days: ScheduleDay[] }>("/api/schedule", send("POST", apply ?? {}))
      if (apply) { setDays(res.days); setVersion((v) => v + 1); setFound(null) }
      else setFound(res)
    } catch (e) { setError((e as Error).message); setFound(null) }
    finally { setBusy(false) }
  }

  useEffect(() => {
    ;(async () => {
      setMe(await api<PublicAccount>("/api/me"))
      setDays(await api<ScheduleDay[]>("/api/schedule"))
    })().catch((e) => setError(e.message))
  }, [])

  const upcoming = useMemo(() => (days ?? []).filter((d) => d.date >= today), [days, today])
  const past = useMemo(() => (days ?? []).filter((d) => d.date < today).reverse(), [days, today])

  if (!me || !days) return <main className="dash-main"><p className="muted">{error || "Loading..."}</p></main>
  const isAdmin = me.role === "Admin"

  // Attendance itself is handled by the links, so this page only shows the days and sends people to the absence link.
  const row = (d: ScheduleDay, locked: boolean) => {
    const p = dateParts(d.date)
    const isToday = d.date === today
    return (
      <div key={d.id} className={`sched-row${isToday ? " is-today" : ""}`}>
        <div className="sched-date"><span>{p.wd}</span><strong>{p.day}</strong><span>{p.mo}</span></div>
        <div className="sched-main">
          <div className="sched-title">
            <strong>{d.title || "Class day"}</strong>
            {isToday && <Pill tone="blue">Today</Pill>}
            {d.cancelled && <Pill tone="red">Cancelled</Pill>}
          </div>
          <p className="muted sched-meta">{[timeRange(d), d.location].filter(Boolean).join(" · ") || "Time and place to be announced"}</p>
          {d.notes && <p className="sched-notes">{d.notes}</p>}
          {!locked && !d.cancelled && me.role !== "Admin" && (
            <div className="sched-actions">
              <a className="btn btn-outline btn-sm" href={ABSENCE_URL} target="_blank" rel="noreferrer">Report Absence</a>
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <main className={`dash-main${tab === "edit" ? " wide" : ""}`}>
      <div className="page-title">
        <div>
          <h1>Schedule</h1>
          <p>Every class date. Can&apos;t make one? Use Report absence.</p>
        </div>
        {isAdmin && tab === "schedule" && <div className="btn-row"><button className="btn btn-outline" disabled={busy} onClick={() => fromSheet()}>{busy ? "Checking..." : "Import Dates"}</button><button className="btn btn-outline info-btn" aria-label="How to import dates" title="How to import dates" onClick={() => setHelp(true)}>i</button></div>}
      </div>

      {isAdmin && (
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === "schedule"} className={`tab${tab === "schedule" ? " active" : ""}`} onClick={() => { if (unsaved && !confirm("Leave without saving your schedule changes?")) return; setUnsaved(false); setTab("schedule") }}>Schedule</button>
          <button role="tab" aria-selected={tab === "edit"} className={`tab${tab === "edit" ? " active" : ""}`} onClick={() => setTab("edit")}>Edit Schedule</button>
        </div>
      )}
      {error && <p className="form-error">{error}</p>}

      {tab === "edit" && isAdmin ? (
        <ScheduleEditor key={version} days={days} onSaved={(d) => setDays(d)} onDirty={setUnsaved} />
      ) : (
        <>
          {days.length === 0 && (
            <div className="panel card-pad" style={{ padding: "2rem", textAlign: "center", alignItems: "center" }}>
              <strong>No days on the schedule yet</strong>
              <span className="muted">{isAdmin ? "Open “Edit schedule” to add class days." : "An admin will add the class days soon."}</span>
            </div>
          )}
          <div className="sched-list">{upcoming.map((d) => row(d, false))}</div>
          {days.length > 0 && upcoming.length === 0 && <p className="muted">No upcoming days.</p>}
          {past.length > 0 && (
            <>
              <button className="btn btn-outline btn-sm" style={{ marginTop: "1.5rem" }} onClick={() => setShowPast(!showPast)}>{showPast ? "Hide" : "Show"} Past Days ({past.length})</button>
              {showPast && <div className="sched-list" style={{ marginTop: ".75rem" }}>{past.map((d) => row(d, true))}</div>}
            </>
          )}
        </>
      )}
      {help && (
        <Modal title="How To Import Dates" onClose={() => setHelp(false)}>
          <ol style={{ margin: 0, paddingLeft: "1.25rem", lineHeight: 1.7 }}>
            <li>Open the spreadsheet with the button below.</li>
            <li>Open the “Class Schedule” tab.</li>
            <li>In column A, type one class date per row as mm/dd/yy, like 11/14/26.</li>
            <li>Come back here, click Import Dates, then OK, Publish.</li>
          </ol>
          <div className="modal-actions">
            <button className="btn btn-outline" onClick={() => setHelp(false)}>Close</button>
            <a className="btn btn-green" href="/dashboard/spreadsheet" target="_blank" rel="noreferrer">Open Spreadsheet</a>
          </div>
        </Modal>
      )}
      {found && (
        <Modal title="Schedule from the spreadsheet" onClose={() => setFound(null)}>
          {found.bad.length > 0 && (
            <div className="notice warn">
              <strong>Wrong date format. Use mm/dd/yy, like 11/14/26. These were skipped:</strong>
              <ul style={{ margin: 0 }}>{found.bad.map((b) => <li key={b}>{b}</li>)}</ul>
              Nothing is removed until they are fixed.
            </div>
          )}
          {found.add.length + found.remove.length === 0 && <p style={{ margin: 0 }}>{found.bad.length ? "No new dates to add." : "Nothing to change: the schedule already matches the spreadsheet."}</p>}
          {([["New class days (9:00 AM to 12:00 PM)", found.add], ["Removed, no longer on the spreadsheet", found.remove]] as const).map(([label, list]) => list.length > 0 && (
            <div key={label}>
              <strong>{label}</strong>
              <ul style={{ margin: 0 }}>{list.map((d) => <li key={d}>{fmtDate(d)}</li>)}</ul>
            </div>
          ))}
          <div className="modal-actions">
            <button className="btn btn-outline" onClick={() => setFound(null)}>{found.add.length + found.remove.length ? "Cancel" : "Close"}</button>
            {found.add.length + found.remove.length > 0 && <button className="btn btn-green" disabled={busy} onClick={() => fromSheet({ publish: found.add, remove: found.remove })}>OK, Publish</button>}
          </div>
        </Modal>
      )}
    </main>
  )
}
