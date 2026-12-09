"use client"

import { useState } from "react"
import { api, send } from "@/lib/client"

/** What a locked-down account sees after signing in. Nothing else in the app works until the recovery code is entered. */
export default function LockedScreen() {
  const [code, setCode] = useState("")
  const [err, setErr] = useState("")
  const [busy, setBusy] = useState(false)

  async function unlock(e: React.FormEvent) {
    e.preventDefault()
    setErr(""); setBusy(true)
    try { await api("/api/lock/unlock", send("POST", { code })); window.location.reload() }
    catch (e2) { setErr((e2 as Error).message) } finally { setBusy(false) }
  }
  async function signOut() {
    await fetch("/api/logout", { method: "POST" })
    window.location.href = "/"
  }

  return (
    <main className="lock-screen">
      <form className="panel lock-card" onSubmit={unlock}>
        <h1>This account is locked</h1>
        <p>This account is locked for security reasons. Enter the recovery code to open it.</p>
        {err && <div className="notice warn" role="alert" style={{ margin: 0 }}>{err}</div>}
        <div className="field">
          <label htmlFor="rc">Recovery code</label>
          <input id="rc" className="input" type="password" autoComplete="off" required value={code} onChange={(e) => setCode(e.target.value)} />
        </div>
        <p className="muted" style={{ margin: 0, fontSize: ".88rem" }}>Consult the app developer for the recovery code.</p>
        <div className="btn-row">
          <button className="btn btn-green" type="submit" disabled={busy || !code}>{busy ? "Checking..." : "Unlock"}</button>
          <button className="btn btn-outline" type="button" onClick={signOut}>Sign out</button>
        </div>
      </form>
    </main>
  )
}
