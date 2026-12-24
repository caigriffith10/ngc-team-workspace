"use client"

import { useEffect, useState } from "react"
import Modal from "@/components/Modal"
import type { Login } from "@/lib/bulk"
import { api, send } from "@/lib/client"
import { csvCell } from "@/lib/service"
import { PublicAccount } from "@/lib/types"
import { nameKey, randomPassword } from "@/lib/username"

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
  const [list, setList] = useState<string | null>(null) // open while adding from a list
  const [added, setAdded] = useState<{ logins: Login[]; made: number } | null>(null)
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
      setMsg({ ok: true, text: "Saved." })
      setShown({})
      close()
      await load()
    } catch (err) { setMsg({ ok: false, text: (err as Error).message }) } finally { setBusy(false) }
  }

  const closeList = () => { setList(null); setAdded(null); setListErr("") }
  async function addList(e: React.FormEvent) {
    e.preventDefault()
    setListErr(""); setBusy(true)
    try {
      const out = await api<{ logins: Login[]; made: number }>("/api/accounts", send("POST", { list }))
      setAdded(out)
      downloadLogins(out.logins) // right away: admin passwords are never shown again
      await load()
    } catch (err) { setListErr((err as Error).message) } finally { setBusy(false) }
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
      <div className="page-title"><div><h1>Accounts</h1><p>You create each volunteer&apos;s login and can look up or reset their password. Only the root account makes admins.</p></div><div className="btn-row"><button className="btn btn-outline" onClick={() => setList(sheetNames.join("\n"))}>Add From A List</button></div></div>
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
      {list !== null && (
        <Modal title="Add From A List" onClose={closeList}>
          {added ? (
            <>
              <p style={{ margin: 0 }}>{added.made} new {added.made === 1 ? "login" : "logins"}. The list (app-accounts.csv) is in your Downloads folder. Keep it private: it has the passwords.</p>
              <div className="modal-actions">
                <button className="btn btn-outline" onClick={() => downloadLogins(added.logins)}>Download Again</button>
                <button className="btn btn-green" onClick={closeList}>Done</button>
              </div>
            </>
          ) : (
            <form style={{ display: "contents" }} onSubmit={addList}>
              <p className="muted" style={{ margin: 0 }}>One name per line{me?.root ? ". Add “, admin” after a name to make them an admin" : ""}. Anyone who already has a login keeps it.</p>
              {listErr && <div className="notice warn" style={{ margin: 0 }}>{listErr}</div>}
              <textarea className="input" rows={14} aria-label="Names" required value={list} onChange={(e) => setList(e.target.value)} />
              <div className="modal-actions">
                <button type="button" className="btn btn-outline" onClick={closeList}>Cancel</button>
                <button type="submit" className="btn btn-green" disabled={busy}>{busy ? "Creating..." : "Create Logins"}</button>
              </div>
            </form>
          )}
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
