"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Pill } from "@/components/StatusPill"
import { api, send } from "@/lib/client"
import { fmtSize } from "@/lib/clientFiles"
import { saveReportPdf, saveReportPhoto } from "@/lib/reportRender"
import { reportFacts, whenLabel } from "@/lib/reportView"
import { REPORT_KINDS, ReportStatus, ReportSummary, reportKindLabel } from "@/lib/types"

const STATUS_PILL: Record<ReportStatus, { tone: string; label: string }> = {
  new: { tone: "amber", label: "New" },
  important: { tone: "orange", label: "Important" },
  dismissed: { tone: "gray", label: "Dismissed" },
}
/** One "Export" button that opens a small menu: PDF or PNG photo. */
function ExportMenu({ busy, onPick }: { busy: string; onPick: (as: "pdf" | "photo") => void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false) }
    document.addEventListener("mousedown", away); document.addEventListener("keydown", esc)
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc) }
  }, [open])
  const working = busy === "pdf" || busy === "photo"
  return (
    <div className="menu-wrap" ref={box}>
      <button className="btn btn-sm btn-outline" aria-haspopup="true" aria-expanded={open} disabled={working} onClick={() => setOpen((v) => !v)}>{working ? "Preparing..." : "Export ▾"}</button>
      {open && (
        <div className="menu" role="menu">
          <button role="menuitem" onClick={() => { setOpen(false); onPick("pdf") }}>Export as PDF</button>
          <button role="menuitem" onClick={() => { setOpen(false); onPick("photo") }}>Export as PNG photo</button>
        </div>
      )}
    </div>
  )
}
const tellBell = () => window.dispatchEvent(new Event("ngc:notify")) // refreshes the number in the top-right bubble

export default function ReportsPage() {
  const [reports, setReports] = useState<ReportSummary[] | null>(null)
  const [error, setError] = useState("")
  const [kind, setKind] = useState<string>("all")
  const [status, setStatus] = useState<ReportStatus | "all">("new")
  const [busy, setBusy] = useState("")
  const [confirmClear, setConfirmClear] = useState(false)

  const load = useCallback(async () => {
    try { setReports(await api<ReportSummary[]>("/api/reports")); setError(""); tellBell() } catch (e) { setError((e as Error).message) }
  }, [])
  useEffect(() => { void load() }, [load])

  async function move(r: ReportSummary, next: ReportStatus) {
    setBusy(r.id + next)
    try { await api(`/api/reports/${r.id}`, send("PATCH", { status: next })); await load() } catch (e) { setError((e as Error).message) } finally { setBusy("") }
  }
  async function clearDismissed() {
    setBusy("clear"); setError("")
    try { await api("/api/reports", send("DELETE")); setConfirmClear(false); await load() } catch (e) { setError((e as Error).message) } finally { setBusy("") }
  }
  async function save(r: ReportSummary, as: "pdf" | "photo") {
    setBusy(r.id + as); setError("")
    try { await (as === "pdf" ? saveReportPdf(r) : saveReportPhoto(r)) } catch (e) { setError((e as Error).message || "Couldn't save that report.") } finally { setBusy("") }
  }

  const count = (s: ReportStatus) => (reports ?? []).filter((r) => r.status === s).length
  const shown = useMemo(() => (reports ?? []).filter((r) => (kind === "all" || r.kind === kind) && (status === "all" || r.status === status)), [reports, kind, status])

  return (
    <main className="dash-main">
      <div className="page-title">
        <div><h1>Reports</h1><p>Problems and concerns people sent in, with everything they wrote and attached.{reports ? ` ${count("new")} new.` : ""}</p></div>
        <div className="btn-row">
          {reports && count("dismissed") > 0 && <button className="btn btn-danger" onClick={() => setConfirmClear(true)}>Clear dismissed ({count("dismissed")})</button>}
          <button className="btn btn-outline" onClick={load}>Refresh</button>
        </div>
      </div>
      {error && <div className="notice warn">{error}</div>}
      {confirmClear && (
        <div className="notice warn" role="alert">
          <strong>Permanently delete {count("dismissed")} dismissed report{count("dismissed") === 1 ? "" : "s"}?</strong> This can&apos;t be undone. New and Important reports are not touched. Export any you want to keep first.
          <div className="btn-row" style={{ marginTop: ".6rem" }}>
            <button className="btn btn-danger btn-sm" disabled={busy === "clear"} onClick={clearDismissed}>{busy === "clear" ? "Deleting..." : "Yes, delete them"}</button>
            <button className="btn btn-outline btn-sm" onClick={() => setConfirmClear(false)}>Cancel</button>
          </div>
        </div>
      )}

      <div className="toolbar">
        <div className="btn-row">
          {([["new", "New"], ["important", "Important"], ["dismissed", "Dismissed"], ["all", "All"]] as const).map(([v, label]) => (
            <button key={v} className={`btn btn-sm ${status === v ? "btn-green" : "btn-outline"}`} onClick={() => setStatus(v)}>{label}{reports && v !== "all" && count(v) > 0 ? ` (${count(v)})` : ""}</button>
          ))}
        </div>
        <div className="btn-row">
          {[{ id: "all", label: "Every type" }, ...REPORT_KINDS].map((k) => (
            <button key={k.id} className={`btn btn-sm ${kind === k.id ? "btn-green" : "btn-outline"}`} onClick={() => setKind(k.id)}>{k.label}</button>
          ))}
        </div>
      </div>

      {!reports && !error && <p className="muted">Loading...</p>}
      {reports && shown.length === 0 && <div className="empty-note"><span>{reports.length === 0 ? "No reports yet." : "No reports match."}</span></div>}

      <div className="req-list">
        {shown.map((r) => {
          const pill = STATUS_PILL[r.status]
          return (
            <article key={r.id} className="panel req-card">
              <div className="req-top">
                <div className="tags">
                  <Pill tone="purple">{reportKindLabel(r.kind)}</Pill>
                  {r.urgency === "urgent" && <Pill tone="red">Urgent</Pill>}
                  <strong>{r.summary}</strong>
                </div>
                <Pill tone={pill.tone}>{pill.label}</Pill>
              </div>
              <dl className="facts">{reportFacts(r).map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>
              <div className="rep-body">{r.description}</div>
              {r.files.length > 0 && (
                <div className="rep-files">
                  {r.files.map((f) => (
                    <a key={f.id} href={`/api/reports/${r.id}/files/${f.id}`} target="_blank" rel="noopener noreferrer" title={f.name}>
                      {f.mime.startsWith("image/") ? <img src={`/api/reports/${r.id}/files/${f.id}`} alt={f.name} loading="lazy" /> : <span className="chip">{f.mime.split("/")[1]?.toUpperCase().slice(0, 6) || "FILE"}</span>}
                      <span>{f.name} <span className="muted">({fmtSize(f.size)})</span></span>
                    </a>
                  ))}
                </div>
              )}
              <div className="btn-row" style={{ marginTop: ".9rem" }}>
                {r.status !== "important" && <button className="btn btn-sm btn-green" disabled={busy === r.id + "important"} onClick={() => move(r, "important")}>Move to important</button>}
                {r.status !== "dismissed" && <button className="btn btn-sm btn-outline" disabled={busy === r.id + "dismissed"} onClick={() => move(r, "dismissed")}>Mark dismissed</button>}
                {r.status !== "new" && <button className="btn btn-sm btn-outline" disabled={busy === r.id + "new"} onClick={() => move(r, "new")}>Mark as new</button>}
                <ExportMenu busy={busy.startsWith(r.id) ? busy.slice(r.id.length) : ""} onPick={(as) => save(r, as)} />
              </div>
              {r.status !== "new" && r.statusByName && <p className="muted" style={{ fontSize: ".82rem", margin: ".5rem 0 0" }}>Marked {r.status} by {r.statusByName}{r.statusAt ? ` · ${whenLabel(r.statusAt)}` : ""}</p>}
            </article>
          )
        })}
      </div>
    </main>
  )
}
