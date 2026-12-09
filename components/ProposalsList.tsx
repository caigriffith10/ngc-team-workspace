"use client"

import { useState } from "react"
import { Pill } from "@/components/StatusPill"
import ClearReviewed from "@/components/ClearReviewed"
import RetentionNote from "@/components/RetentionNote"
import { HoursProposal, RequestStatus } from "@/lib/types"
import { useRunner } from "@/lib/useService"

type Act = (body: Record<string, unknown>) => Promise<{ proposed?: boolean }>
const STATUS_TONE: Record<RequestStatus, string> = { pending: "amber", approved: "green", denied: "red" }
const STATUS_LABEL: Record<RequestStatus, string> = { pending: "Waiting for review", approved: "Approved", denied: "Denied" }

/** Senior Lead hours edit requests waiting for an admin, with Approve / Deny. A lead sees only their own, with Withdraw. */
export default function ProposalsList({ proposals, act, lead }: { proposals: HoursProposal[]; act: Act; lead?: boolean }) {
  const [showDecided, setShowDecided] = useState(false)
  const all = [...proposals].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  const pending = all.filter((p) => p.status === "pending")
  const decided = all.filter((p) => p.status !== "pending")
  const { run, busy } = useRunner(act)
  return (
    <>
      <RetentionNote />
      {pending.length === 0 && <div className="empty-note"><span>{lead ? "You have no requests waiting for an admin." : "No Senior Lead requests waiting."}</span></div>}
      <div className="req-list">{pending.map((p) => <ProposalCard key={p.id} p={p} act={act} lead={lead} />)}</div>
      {decided.length > 0 && (
        <>
          <div className="btn-row" style={{ margin: "1.25rem 0 .5rem" }}>
            <button className="btn btn-outline btn-sm" onClick={() => setShowDecided((v) => !v)}>{showDecided ? "Hide" : "Show"} reviewed ({decided.length})</button>
            <ClearReviewed count={decided.length} what={decided.length === 1 ? (lead ? "request of yours" : "Senior Lead request") : (lead ? "requests of yours" : "Senior Lead requests")} busy={busy} onClear={() => run({ action: "clear-reviewed", kind: "proposals" })} />
          </div>
          {showDecided && <div className="req-list">{decided.map((p) => <ProposalCard key={p.id} p={p} act={act} lead={lead} />)}</div>}
        </>
      )}
    </>
  )
}

function ProposalCard({ p, act, lead }: { p: HoursProposal; act: Act; lead?: boolean }) {
  const [note, setNote] = useState("")
  const [confirming, setConfirming] = useState(false)
  const { run, busy, err } = useRunner(act)
  const facts = [
    { label: "Senior Lead", value: p.proposedByName },
    ...(p.userName ? [{ label: "Volunteer being edited", value: p.userName }] : []),
    ...(p.details ?? []).filter((d) => d.label !== "Volunteer"),
    { label: "Sent", value: new Date(p.createdAt).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) },
  ]
  return (
    <div className="panel req-card">
      <div className="req-top">
        <div><Pill tone="purple">Senior Lead hours edit request</Pill> <strong>{p.summary}</strong></div>
        <Pill tone={STATUS_TONE[p.status]}>{p.status === "pending" ? "Waiting for an admin" : STATUS_LABEL[p.status]}</Pill>
      </div>
      <dl className="facts">{facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>
      <div className="reason"><strong>Reason from {lead ? "you" : p.proposedByName}:</strong> {p.reason || <span className="muted">none given</span>}</div>
      {err && <div className="notice warn" style={{ margin: ".5rem 0 0" }}>{err}</div>}
      {p.status === "pending" && !lead && (
        <div className="adjust-form" style={{ marginTop: ".75rem" }}>
          <div className="field grow"><label htmlFor={`pn-${p.id}`}>Note back to the Senior Lead (optional)</label><input id={`pn-${p.id}`} className="input" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <button className="btn btn-green" disabled={busy} onClick={() => run({ action: "decide-proposal", id: p.id, decision: "approve", adminNote: note })}>Approve and apply</button>
          <button className="btn btn-danger" disabled={busy} onClick={() => run({ action: "decide-proposal", id: p.id, decision: "deny", adminNote: note })}>Deny</button>
        </div>
      )}
      {p.status === "pending" && lead && (
        <div className="btn-row" style={{ marginTop: ".75rem" }}>
          {!confirming
            ? <button className="btn btn-danger btn-sm" onClick={() => setConfirming(true)}>Cancel request</button>
            : <>
                <span className="muted" style={{ fontSize: ".88rem" }}>Cancel this request? The admin won&apos;t see it any more.</span>
                <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => run({ action: "cancel-proposal", id: p.id })}>Yes, cancel it</button>
                <button className="btn btn-outline btn-sm" onClick={() => setConfirming(false)}>Keep it</button>
              </>}
        </div>
      )}
      {p.status !== "pending" && <div className="muted" style={{ fontSize: ".85rem", marginTop: ".4rem" }}>{p.decidedByName && `Reviewed by ${p.decidedByName}. `}{p.adminNote && `Note: ${p.adminNote}`}</div>}
    </div>
  )
}
