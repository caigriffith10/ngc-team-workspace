"use client"

import { useEffect, useState } from "react"
import Modal from "@/components/Modal"
import RecoveryGate from "@/components/RecoveryGate"
import { api, send } from "@/lib/client"
import { PublicAccount } from "@/lib/types"
import { applyTheme, storedTheme, ThemeChoice } from "@/lib/theme"

type SheetStatus = { sheetUrl: string; inUse: string; connected: boolean; message: string; sessionCount: number; attendanceCount: number; unmatched: string[] }

/** Admin only: the spreadsheet / Apps Script link that feeds Service Hours and the Attendance Tracker. */
function SpreadsheetSetting() {
  const [st, setSt] = useState<SheetStatus | null>(null)
  const [url, setUrl] = useState("")
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => { api<SheetStatus>("/api/service/settings").then((s) => { setSt(s); setUrl(s.sheetUrl) }).catch(() => {}) }, [])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setMsg(null)
    try {
      const s = await api<SheetStatus>("/api/service/settings", send("PUT", { sheetUrl: url }))
      setSt(s); setUrl(s.sheetUrl)
      setMsg(s.connected ? { ok: true, text: `Connected. Read ${s.sessionCount} sign-in row${s.sessionCount === 1 ? "" : "s"} and ${s.attendanceCount} attendance mark${s.attendanceCount === 1 ? "" : "s"}.` } : { ok: false, text: s.message })
    } catch (err) { setMsg({ ok: false, text: (err as Error).message }) } finally { setBusy(false) }
  }

  return (
    <section className="panel setting">
      <h2>Attendance spreadsheet</h2>
      <p className="muted" style={{ margin: 0 }}>
        Paste the Google Sheets link (or the Google Apps Script web app link) that volunteers sign in and out on. Service Hours and the Attendance Tracker read from it, and nothing is ever written back to it.
        For a sheet, set Share to <strong>Anyone with the link</strong> (Viewer).
      </p>
      {msg && <div className={msg.ok ? "notice" : "notice warn"} style={{ margin: 0 }}>{msg.text}</div>}
      <form onSubmit={save} style={{ display: "contents" }}>
        <div className="field" style={{ maxWidth: "40rem" }}>
          <label htmlFor="sheet-url">Spreadsheet link</label>
          <input id="sheet-url" className="input" type="url" placeholder="https://docs.google.com/spreadsheets/d/…" value={url} onChange={(e) => setUrl(e.target.value)} />
        </div>
        <div className="btn-row">
          <button className="btn btn-green" type="submit" disabled={busy}>{busy ? "Saving..." : "Save"}</button>
          {st?.inUse && !st.sheetUrl && <span className="muted" style={{ fontSize: ".85rem" }}>Currently using the link set in the server files.</span>}
        </div>
      </form>
      {st && st.unmatched.length > 0 && <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>On the sheet but not matched to an account (name or email must match): {st.unmatched.join(", ")}</p>}
    </section>
  )
}

/** Admin only, at the very bottom of Settings: lock this account down if the login may have leaked. Button -> recovery code -> type "proceed". */
function LockdownSetting() {
  const [step, setStep] = useState<"closed" | "code" | "proceed">("closed")
  const [code, setCode] = useState("")
  const [word, setWord] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const ready = word.trim().toLowerCase() === "proceed"

  async function lock(e: React.FormEvent) {
    e.preventDefault()
    if (!ready) return
    setErr(""); setBusy(true)
    try { await api("/api/lock", send("POST", { confirm: word, recoveryCode: code })); window.location.href = "/" }
    catch (e2) { setErr((e2 as Error).message); setBusy(false) }
  }
  const close = () => { setStep("closed"); setCode(""); setWord(""); setErr("") }

  return (
    <section className="panel setting">
      <h2>Account lockdown</h2>
      <p className="muted" style={{ margin: 0 }}>
        Use this if you think the admin login has leaked. It signs out everyone using this account, and the account then stays locked
        (&ldquo;this account is locked for security reasons&rdquo;) until the recovery code is entered. Afterwards, look into changing the admin password on the Accounts page.
        It needs the recovery code. Consult the app developer for the recovery code.
      </p>
      <div><button className="btn btn-danger" onClick={() => setStep("code")}>Lock down this account</button></div>

      {step === "code" && <RecoveryGate title="Lock down this account" message="Enter the recovery code to start the lockdown." onClose={close} onVerified={(c) => { setCode(c); setStep("proceed") }} />}
      {step === "proceed" && (
        <Modal title="Lock down this account?" onClose={close}>
          <p style={{ margin: 0 }}>Everyone signed in with this account will be signed out, and it will stay locked until the recovery code is entered.</p>
          {err && <div className="notice warn" role="alert" style={{ margin: 0 }}>{err}</div>}
          <form onSubmit={lock} style={{ display: "contents" }}>
            <div className="field">
              <label htmlFor="lock-word">Type <strong>proceed</strong> to lock it down</label>
              <input id="lock-word" className="input" autoComplete="off" autoFocus value={word} onChange={(e) => setWord(e.target.value)} />
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-outline" onClick={close}>Cancel</button>
              <button className="btn btn-danger" type="submit" disabled={!ready || busy}>{busy ? "Locking..." : "Lock it down"}</button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  )
}

export default function SettingsPage() {
  const [theme, setTheme] = useState<ThemeChoice>("system")
  const [me, setMe] = useState<PublicAccount | null>(null)
  const [displayName, setDisplayName] = useState("")
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    setTheme(storedTheme())
    api<PublicAccount>("/api/me").then((m) => { setMe(m); setDisplayName(m.name); setTheme(m.theme ?? "system") }).catch(() => {})
  }, [])

  function chooseTheme(t: ThemeChoice) {
    setTheme(t)
    applyTheme(t)
    // Save it on this person's account so it follows them to any device.
    api("/api/me", send("PATCH", { theme: t })).catch(() => {})
  }

  async function saveName(e: React.FormEvent) {
    e.preventDefault()
    setMsg(null)
    try {
      const m = await api<PublicAccount>("/api/me", send("PATCH", { name: displayName }))
      setMe(m)
      setMsg({ ok: true, text: "Name updated. The dashboard will greet you with it." })
    } catch (err) { setMsg({ ok: false, text: (err as Error).message }) }
  }

  return (
    <main className="dash-main">
      <div className="page-title"><div><h1>Settings</h1><p>{me ? `${me.name} · ${me.role}` : ""}</p></div></div>

      <section className="panel setting">
        <h2>Appearance</h2>
        <div className="theme-options">
          <button className={`theme-option${theme === "system" ? " on" : ""}`} onClick={() => chooseTheme("system")}> Match device</button>
          <button className={`theme-option${theme === "light" ? " on" : ""}`} onClick={() => chooseTheme("light")}> Light mode</button>
          <button className={`theme-option${theme === "dark" ? " on" : ""}`} onClick={() => chooseTheme("dark")}> Dark mode</button>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>Match device follows your phone or computer, switching automatically when it changes. Light or Dark stays put no matter what the device does. Saved to your account.</p>
      </section>

      {me?.role === "Admin" && <SpreadsheetSetting />}

      <section className="panel setting">
        <h2>Your account</h2>
        <div className="notice warn" style={{ margin: 0 }}>
          <strong>Admin accounts can view your username and password.</strong>{" "}
          Don&apos;t reuse a password from anywhere else.
        </div>
        {msg && <div className={msg.ok ? "notice" : "notice warn"} style={{ margin: 0 }}>{msg.text}</div>}

        <form onSubmit={saveName} style={{ display: "contents" }}>
          <div className="field">
            <label htmlFor="dn">Display name</label>
            <input id="dn" className="input" required value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </div>
          <div><button className="btn btn-green btn-inline" type="submit">Change name</button></div>
        </form>

        <hr style={{ border: 0, borderTop: "1px solid var(--border)", width: "100%" }} />

        <p className="muted" style={{ margin: 0 }}>
          Your username is <strong>{me?.username}</strong>. To change your username or password, ask an admin.
        </p>
      </section>

      {me?.role === "Admin" && <LockdownSetting />}
    </main>
  )
}
