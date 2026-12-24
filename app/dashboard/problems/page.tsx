"use client"

import { useCallback, useEffect, useState } from "react"
import { api, send } from "@/lib/client"
import { Problem } from "@/lib/types"

export default function ProblemsPage() {
  const [list, setList] = useState<Problem[] | null>(null)
  const [error, setError] = useState("")
  const load = useCallback(() => api<Problem[]>("/api/problems").then(setList).catch((e) => setError(e.message)), [])
  useEffect(() => { void load() }, [load])

  async function mark(id: string, done: boolean) {
    try { await api("/api/problems", send("PATCH", { id, done })); await load() } catch (e) { setError((e as Error).message) }
  }

  async function clear() {
    if (!confirm("Clear every report, fixed or not? This can't be undone.")) return
    try { await api("/api/problems", send("DELETE")); await load() } catch (e) { setError((e as Error).message) }
  }

  return (
    <main className="dash-main">
      <div className="page-title"><div><h1>Technical problems</h1><p>What people reported about the app.</p></div>{!!list?.length && <div className="btn-row"><button className="btn btn-outline" onClick={clear}>Clear List</button></div>}</div>
      {error && <p className="form-error">{error}</p>}
      <div className="panel table-wrap">
        <table className="table">
          <thead><tr><th>When</th><th>Who</th><th>Problem</th><th /></tr></thead>
          <tbody>
            {list?.length === 0 && <tr><td colSpan={4} className="muted center">Nothing reported.</td></tr>}
            {list?.map((p) => (
              <tr key={p.id}>
                <td>{new Date(p.at).toLocaleDateString()}</td><td>{p.name}</td>
                <td style={{ whiteSpace: "pre-wrap" }}>{p.done ? <span className="muted">{p.text}</span> : p.text}</td>
                <td className="right"><button className="link-btn" onClick={() => mark(p.id, !p.done)}>{p.done ? "Reopen" : "Mark Fixed"}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  )
}
