"use client"

import { useEffect, useState } from "react"
import Modal from "@/components/Modal"
import type { Login } from "@/lib/bulk"
import { api, send } from "@/lib/client"
import { csvCell } from "@/lib/service"
import { PublicAccount } from "@/lib/types"
import { adminChanges, adminChoices, cleanUsername, nameKey, randomPassword } from "@/lib/username"

function downloadLogins(logins: Login[]) {
  const csv = [["Name", "App Username", "App Password"], ...logins.map((l) => [l.name, l.username, l.password])].map((r) => r.map(csvCell).join(",")).join("\r\n")
  const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv" }))
  Object.assign(document.createElement("a"), { href: url, download: "app-accounts.csv" }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const blank = { name: "", username: "", email: "", password: "", role: "Volunteer", sheetName: "" }

export default function AccountsPage() {
  const [rows, setRows] = useState<PublicAccount[]>([])
  const [form, setForm] = useState(blank)
  const [editing, setEditing] = useState<PublicAccount | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [me, setMe] = useState<PublicAccount | null>(null)
  const [shown, setShown] = useState<Record<string, string>>({})
  const [sheetNames, setSheetNames] = useState<string[]>([])
  const [picks, setPicks] = useState<string[] | null>(null) // names ticked in Manage Admins, open while not null
  const [renamed, setRenamed] = useState<{ name: string; from: string; to: string } | null>(null) // reminder to update the spreadsheet
  const [saved, setSaved] = useState<{ logins: Login[]; removed: number } | null>(null)
  const [listErr, setListErr] = useState("")

  const load = () => api<PublicAccount[]>("/api/accounts").then(setRows).catch((e) => setMsg({ ok: false, text: e.message }))
  useEffect(() => { load(); api<PublicAccount>("/api/me").then(setMe).catch(() => {}); api<string[]>("/api/accounts?sheet=names").then(setSheetNames).catch(() => {}) }, [])
  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value })
  const ownRow = editing?.role === "Admin" && editing.id === me?.id // your own admin password is changed in Settings
  const promoting = form.role === "Admin" && editing?.role === "Volunteer"
  const close = () => { setEditing(null); setForm(blank) }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (editing && nameKey(form.sheetName || editing.name) !== nameKey(editing.sheetName || editing.name)
      && !confirm(`Change ${editing.name}'s name on the sign-in sheet? Hours already read from the sheet are removed, unless the sheet lists them under the new name. Hand-added hours stay.`)) return
    setMsg(null); setBusy(true)
    try {
      if (editing) await api(`/api/accounts/${editing.id}`, send("PATCH", ownRow ? { ...form, password: "" } : form))
      else await api("/api/accounts", send("POST", form))
      const to = cleanUsername(form.username)
      if (editing && to !== editing.username) setRenamed({ name: form.name.trim() || editing.name, from: editing.username, to })
      setMsg({ ok: true, text: "Saved." })
      setShown({})
      close()
      await load()
    } catch (err) { setMsg({ ok: false, text: (err as Error).message }) } finally { setBusy(false) }
  }

  const closeAdmins = () => { setPicks(null); setSaved(null); setListErr("") }
  const choices = picks ? adminChoices(rows, sheetNames) : []
  const changes = adminChanges(choices, picks ?? [])
  async function saveAdmins(e: React.FormEvent) {
    e.preventDefault()
    setListErr(""); setBusy(true)
    try {
      for (const id of changes.remove) await api(`/api/accounts/${id}`, send("PATCH", { role: "Volunteer" }))
      const logins = changes.add.length ? (await api<{ logins: Login[] }>("/api/accounts", send("POST", { list: changes.add.map((n) => `${n}, admin`).join("\n") }))).logins : []
      setSaved({ logins, removed: changes.remove.length })
      if (logins.length) downloadLogins(logins) // right away: admin passwords are never shown again
    } catch (err) { setListErr((err as Error).message) } finally { setBusy(false); await load() }
  }

  async function show(r: PublicAccount) {
    if (r.id in shown) return setShown(({ [r.id]: _, ...rest }) => rest)
    try {
      const { password } = await api<{ password: string }>(`/api/accounts/${r.id}`)
      setShown((s) => ({ ...s, [r.id]: password || "Not saved yet. It appears after they sign in, or set a new one." }))
    } catch (err) { setMsg({ ok: false, text: (err as Error).message }) }
  }

  async function remove(r: PublicAccount) {
    if (!confirm(`Delete ${r.name} (${r.username})? Their course records are removed too.`)) return
    try { await api(`/api/accounts/${r.id}`, send("DELETE")); load() } catch (err) { setMsg({ ok: false, text: (err as Error).message }) }
  }

  return (
    <main className="dash-main wide">
      <div className="page-title"><div><h1>Accounts</h1><p>You create each volunteer&apos;s login and can look up or reset their password. Only the root account makes admins.</p></div>{me?.root && <button className="btn btn-outline" onClick={() => setPicks(rows.filter((r) => r.role === "Admin" && !r.root).map((r) => r.name))}>Manage Admins</button>}</div>
      {msg && <div className={msg.ok ? "notice" : "notice warn"}>{msg.text}</div>}
      <form className="panel form-row" onSubmit={submit}>
        <div className="field"><label htmlFor="n">Full name</label><input id="n" className="input" required value={form.name} onChange={set("name")} /></div>
        <div className="field"><label htmlFor="u">Username</label><input id="u" className="input" required value={form.username} onChange={set("username")} /></div>
        <div className="field"><label htmlFor="e">Email (optional)</label><input id="e" type="email" className="input" value={form.email} onChange={set("email")} /></div>
        {editing && (
          <div className="field"><label htmlFor="sn">Name On Sign-In Sheet</label><input id="sn" className="input" list="sheet-names" placeholder="Same as full name" value={form.sheetName} onChange={set("sheetName")} /><datalist id="sheet-names">{sheetNames.map((n) => <option key={n} value={n} />)}</datalist></div>
        )}
        {me?.root && editing && !editing.root && (
          <div className="field"><label htmlFor="r">Role</label><select id="r" className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option>Volunteer</option><option>Admin</option></select></div>
        )}
        {!ownRow && (
          <>
            <div className="field"><label htmlFor="p">{promoting ? "New admin password (min 10)" : editing ? "New password (leave empty to keep)" : "Password (min 8)"}</label><input id="p" className="input mono" required={!editing || promoting} minLength={form.role === "Admin" ? 10 : 8} value={form.password} onChange={set("password")} /></div>
            <button type="button" className="btn btn-outline btn-inline" onClick={() => setForm({ ...form, password: randomPassword() })}>Suggest</button>
          </>
        )}
        <button type="submit" className="btn btn-green btn-inline" disabled={busy}>{editing ? "Save Changes" : "Create Login"}</button>
        {editing && <button type="button" className="btn btn-outline btn-inline" onClick={close}>Cancel</button>}
      </form>
      {picks && (
        <Modal title="Manage Admins" onClose={closeAdmins}>
          {saved ? (
            <>
              {saved.logins.length > 0 && <p style={{ margin: 0 }}>{saved.logins.length} new {saved.logins.length === 1 ? "admin" : "admins"}. The list (app-accounts.csv) is in your Downloads folder. Keep it private: it has the passwords.</p>}
              {saved.removed > 0 && <p style={{ margin: 0 }}>{saved.removed} {saved.removed === 1 ? "admin" : "admins"} removed. They can still sign in as a volunteer.</p>}
              <div className="modal-actions">
                {saved.logins.length > 0 && <button className="btn btn-outline" onClick={() => downloadLogins(saved.logins)}>Download Again</button>}
                <button className="btn btn-green" onClick={closeAdmins}>Done</button>
              </div>
            </>
          ) : (
            <form style={{ display: "contents" }} onSubmit={saveAdmins}>
              <p className="muted" style={{ margin: 0 }}>Tick a name to make them an admin. Each new admin gets a new password, saved to your computer. Untick to take admin away; they keep their login and records.</p>
              {listErr && <div className="notice warn" style={{ margin: 0 }}>{listErr}</div>}
              <div className="check-grid scroll" role="group" aria-label="Names">
                {choices.map((c) => (
                  <label key={c.name}><input type="checkbox" checked={picks.includes(c.name)} onChange={() => setPicks(picks.includes(c.name) ? picks.filter((n) => n !== c.name) : [...picks, c.name])} /> {c.name}{c.admin ? <span className="muted">· Admin</span> : !c.login && <span className="muted">· no login yet</span>}</label>
                ))}
              </div>
              <div className="modal-actions">
                <button type="button" className="btn btn-outline" onClick={closeAdmins}>Cancel</button>
                <button type="submit" className="btn btn-green" disabled={busy || (!changes.add.length && !changes.remove.length)}>{busy ? "Saving..." : "Save Changes"}</button>
              </div>
            </form>
          )}
        </Modal>
      )}
      {renamed && (
        <Modal title="Update The Spreadsheet Too" onClose={() => setRenamed(null)}>
          <p style={{ margin: 0 }}>{renamed.name}&apos;s username is now <strong>{renamed.to}</strong> (it was {renamed.from}). Change it on the App Users tab of the spreadsheet as well, so their hours stay connected.</p>
          <div className="modal-actions">
            <button className="btn btn-outline" onClick={() => setRenamed(null)}>Done</button>
            <a className="btn btn-green" href="/dashboard/spreadsheet" target="_blank" rel="noreferrer">Open Spreadsheet</a>
          </div>
        </Modal>
      )}
      <div className="panel table-wrap">
        <table className="table">
          <thead><tr><th>Name</th><th>Username</th><th>Email</th><th>Role</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.name}{r.sheetName && <div className="muted">Sheet: {r.sheetName}</div>}</td><td className="mono">{r.username}</td><td>{r.email || <span className="muted">—</span>}</td><td><span className="badge">{r.root ? "Root" : r.role}</span>{r.id in shown && <div className="mono">{shown[r.id]}</div>}</td>
                <td className="right">
                  {r.role !== "Admin" && <button className="link-btn" onClick={() => show(r)}>{r.id in shown ? "Hide Password" : "View Password"}</button>}
                  {(r.role !== "Admin" || r.id === me?.id || me?.root) && <button className="link-btn" onClick={() => { setEditing(r); setForm({ name: r.name, username: r.username, email: r.email, password: "", role: r.role, sheetName: r.sheetName ?? "" }); window.scrollTo({ top: 0, behavior: "smooth" }) }}>Edit</button>}
                  {!r.root && (r.role !== "Admin" || me?.root) && <button className="link-btn danger" onClick={() => remove(r)}>Delete</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  )
}
