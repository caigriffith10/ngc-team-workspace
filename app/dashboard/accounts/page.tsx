"use client"

import { useEffect, useState } from "react"
import { api, send } from "@/lib/client"
import { PublicAccount } from "@/lib/types"

function suggestPassword(): string {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => chars[b % chars.length]).join("")
}

const blank = { name: "", username: "", email: "", password: "" }

export default function AccountsPage() {
  const [rows, setRows] = useState<PublicAccount[]>([])
  const [form, setForm] = useState(blank)
  const [editing, setEditing] = useState<PublicAccount | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const load = () => api<PublicAccount[]>("/api/accounts").then(setRows).catch((e) => setMsg({ ok: false, text: e.message }))
  useEffect(() => { load() }, [])
  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value })
  const adminRow = editing?.role === "Admin" // the admin changes their own password in Settings
  const close = () => { setEditing(null); setForm(blank) }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setMsg(null); setBusy(true)
    try {
      if (editing) await api(`/api/accounts/${editing.id}`, send("PATCH", adminRow ? { ...form, password: "" } : form))
      else await api("/api/accounts", send("POST", form))
      setMsg({ ok: true, text: form.password ? `Saved. Give them this password now, it can't be shown again: ${form.password}` : "Saved." })
      close()
      await load()
    } catch (err) { setMsg({ ok: false, text: (err as Error).message }) } finally { setBusy(false) }
  }

  async function remove(r: PublicAccount) {
    if (!confirm(`Delete ${r.name} (${r.username})? Their course records are removed too.`)) return
    try { await api(`/api/accounts/${r.id}`, send("DELETE")); load() } catch (err) { setMsg({ ok: false, text: (err as Error).message }) }
  }

  return (
    <main className="dash-main wide">
      <div className="page-title"><div><h1>Accounts</h1><p>You create each volunteer&apos;s login. To help someone who forgot, edit them and set a new password.</p></div></div>
      {msg && <div className={msg.ok ? "notice" : "notice warn"}>{msg.text}</div>}
      <form className="panel form-row" onSubmit={submit}>
        <div className="field"><label htmlFor="n">Full name</label><input id="n" className="input" required value={form.name} onChange={set("name")} /></div>
        <div className="field"><label htmlFor="u">Username</label><input id="u" className="input" required value={form.username} onChange={set("username")} /></div>
        <div className="field"><label htmlFor="e">Email (optional)</label><input id="e" type="email" className="input" value={form.email} onChange={set("email")} /></div>
        {!adminRow && (
          <>
            <div className="field"><label htmlFor="p">{editing ? "New password (leave empty to keep)" : "Password (min 8)"}</label><input id="p" className="input mono" required={!editing} minLength={8} value={form.password} onChange={set("password")} /></div>
            <button type="button" className="btn btn-outline btn-inline" onClick={() => setForm({ ...form, password: suggestPassword() })}>Suggest</button>
          </>
        )}
        <button type="submit" className="btn btn-green btn-inline" disabled={busy}>{editing ? "Save changes" : "Create login"}</button>
        {editing && <button type="button" className="btn btn-outline btn-inline" onClick={close}>Cancel</button>}
      </form>
      <div className="panel table-wrap">
        <table className="table">
          <thead><tr><th>Name</th><th>Username</th><th>Email</th><th>Role</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.name}</td><td className="mono">{r.username}</td><td>{r.email || <span className="muted">—</span>}</td><td><span className="badge">{r.role}</span></td>
                <td className="right">
                  <button className="link-btn" onClick={() => { setEditing(r); setForm({ name: r.name, username: r.username, email: r.email, password: "" }); window.scrollTo({ top: 0, behavior: "smooth" }) }}>Edit</button>
                  {r.role !== "Admin" && <button className="link-btn danger" onClick={() => remove(r)}>Delete</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  )
}
