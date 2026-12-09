"use client"

import { useState } from "react"
import Modal from "@/components/Modal"
import { api, send } from "@/lib/client"

/**
 * A pop-up that asks for the recovery code and checks it with the server before letting the person go on.
 * onVerified gets the code (so the next request can send it along). Wrong guesses are counted and limited on the server.
 */
export default function RecoveryGate({ title = "Recovery code required", message, onVerified, onClose }: { title?: string; message: string; onVerified: (code: string) => void; onClose: () => void }) {
  const [code, setCode] = useState("")
  const [err, setErr] = useState("")
  const [busy, setBusy] = useState(false)

  async function check(e: React.FormEvent) {
    e.preventDefault()
    setErr(""); setBusy(true)
    try { await api("/api/recovery/verify", send("POST", { code })); onVerified(code) }
    catch (e2) { setErr((e2 as Error).message); setBusy(false) }
  }

  return (
    <Modal title={title} onClose={onClose}>
      <p style={{ margin: 0 }}>{message}</p>
      {err && <div className="notice warn" role="alert" style={{ margin: 0 }}>{err}</div>}
      <form onSubmit={check} style={{ display: "contents" }}>
        <div className="field">
          <label htmlFor="gate-code">Recovery code</label>
          <input id="gate-code" className="input" type="password" autoComplete="off" autoFocus required value={code} onChange={(e) => setCode(e.target.value)} />
        </div>
        <p className="muted" style={{ margin: 0, fontSize: ".88rem" }}>Consult the app developer for the recovery code.</p>
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
          <button className="btn btn-green" type="submit" disabled={busy || !code}>{busy ? "Checking..." : "Continue"}</button>
        </div>
      </form>
    </Modal>
  )
}
