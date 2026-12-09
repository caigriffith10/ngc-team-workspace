"use client"

import { useState } from "react"

/** "Clear reviewed" with a confirmation: permanently removes the requests that were already approved or denied. */
export default function ClearReviewed({ count, what, extra, busy, onClear }: { count: number; what: string; extra?: string; busy?: boolean; onClear: () => Promise<boolean> | void }) {
  const [asking, setAsking] = useState(false)
  if (count === 0) return null
  if (!asking) return <button className="btn btn-danger btn-sm" onClick={() => setAsking(true)}>Clear reviewed ({count})</button>
  return (
    <div className="notice warn" role="alert" style={{ margin: ".5rem 0", width: "100%" }}>
      <strong>Permanently clear {count} reviewed {what}?</strong> Waiting ones are not touched. This can&apos;t be undone.{extra ? ` ${extra}` : ""}
      <div className="btn-row" style={{ marginTop: ".6rem" }}>
        <button className="btn btn-danger btn-sm" disabled={busy} onClick={async () => { await onClear(); setAsking(false) }}>{busy ? "Clearing..." : "Yes, clear them"}</button>
        <button className="btn btn-outline btn-sm" onClick={() => setAsking(false)}>Cancel</button>
      </div>
    </div>
  )
}
