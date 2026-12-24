"use client"

import { useEffect, useState } from "react"
import { api, send } from "@/lib/client"
import { PublicAccount } from "@/lib/types"
import { applyTheme, storedTheme, ThemeChoice } from "@/lib/theme"

/** The admin changes their own password here. Signing in again is needed afterwards. */
function PasswordSetting({ id }: { id: string }) {
  const [form, setForm] = useState({ currentPassword: "", password: "" })
  const [err, setErr] = useState("")
  async function save(e: React.FormEvent) {
    e.preventDefault()
    setErr("")
    try { await api(`/api/accounts/${id}`, send("PATCH", form)); window.location.href = "/" }
    catch (x) { setErr((x as Error).message) }
  }
  return (
    <form onSubmit={save} style={{ display: "contents" }}>
      {err && <div className="notice warn" style={{ margin: 0 }}>{err}</div>}
      <div className="field"><label htmlFor="pw-old">Current password</label><input id="pw-old" type="password" autoComplete="current-password" className="input" required value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} /></div>
      <div className="field"><label htmlFor="pw-new">New password (min 10)</label><input id="pw-new" type="password" autoComplete="new-password" className="input" required minLength={10} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>
      <div><button className="btn btn-green btn-inline" type="submit">Change Password</button></div>
    </form>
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
      <div className="page-title"><div><h1>Settings</h1><p>{me ? `${me.name} · ${me.root ? "Root" : me.role}` : ""}</p></div></div>

      <section className="panel setting">
        <h2>Appearance</h2>
        <div className="theme-options">
          <button className={`theme-option${theme === "system" ? " on" : ""}`} onClick={() => chooseTheme("system")}> Match Device</button>
          <button className={`theme-option${theme === "light" ? " on" : ""}`} onClick={() => chooseTheme("light")}> Light Mode</button>
          <button className={`theme-option${theme === "dark" ? " on" : ""}`} onClick={() => chooseTheme("dark")}> Dark Mode</button>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>Match device follows your phone or computer, switching automatically when it changes. Light or Dark stays put no matter what the device does. Saved to your account.</p>
      </section>

      <section className="panel setting">
        <h2>Your account</h2>
        {msg && <div className={msg.ok ? "notice" : "notice warn"} style={{ margin: 0 }}>{msg.text}</div>}

        <form onSubmit={saveName} style={{ display: "contents" }}>
          <div className="field">
            <label htmlFor="dn">Display name</label>
            <input id="dn" className="input" required value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </div>
          <div><button className="btn btn-green btn-inline" type="submit">Change Name</button></div>
        </form>

        <hr style={{ border: 0, borderTop: "1px solid var(--border)", width: "100%" }} />

        {me?.role === "Admin" ? <PasswordSetting id={me.id} /> : (
          <p className="muted" style={{ margin: 0 }}>Your username is <strong>{me?.username}</strong>. To change your username or password, ask an admin.</p>
        )}
      </section>
    </main>
  )
}
