"use client"

import { useCallback, useEffect, useState } from "react"
import { Pill } from "@/components/StatusPill"
import { api, send } from "@/lib/client"
import { REQUIREMENTS, STATUS_TEXT, complianceStatus, expiresOn } from "@/lib/compliance"
import { fmtDate } from "@/lib/service"
import { Account } from "@/lib/types"

type Data = { isAdmin: boolean; today: string; people: { id: string; name: string; compliance: NonNullable<Account["compliance"]> }[] }

export default function CompliancePage() {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState("")
  const load = useCallback(() => api<Data>("/api/compliance").then(setData).catch((e) => setError(e.message)), [])
  useEffect(() => { void load() }, [load])

  async function save(userId: string, kind: string, completed: string, verified: boolean) {
    setError("")
    try { await api("/api/compliance", send("PUT", { userId, kind, completed, verified })); await load() }
    catch (e) { setError((e as Error).message) }
  }

  if (!data) return <main className="dash-main"><p className="muted">{error || "Loading..."}</p></main>
  return (
    <main className="dash-main wide">
      <div className="page-title"><div><h1>Compliance</h1><p>{data.isAdmin ? "Enter the date each item was completed, then mark it verified. Each lasts one year." : "Your yearly requirements. Ask an admin if something looks wrong."}</p></div></div>
      {error && <p className="form-error">{error}</p>}
      <div className="panel table-wrap">
        <table className="table">
          <thead><tr><th>Volunteer</th>{REQUIREMENTS.map((r) => <th key={r.id}>{r.label}</th>)}</tr></thead>
          <tbody>
            {data.people.length === 0 && <tr><td colSpan={3} className="muted center">No volunteer accounts yet.</td></tr>}
            {data.people.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td>
                {REQUIREMENTS.map((r) => {
                  const item = p.compliance[r.id]
                  const s = STATUS_TEXT[complianceStatus(item, data.today)]
                  return (
                    <td key={r.id}>
                      <div className="btn-row" style={{ alignItems: "center" }}>
                        <Pill tone={s.tone}>{s.label}</Pill>
                        {data.isAdmin ? (
                          <>
                            <input type="date" className="input" style={{ width: "auto" }} aria-label={`${r.label} completed, ${p.name}`} max={data.today} defaultValue={item?.completed ?? ""}
                              onBlur={(e) => { if (e.target.value !== (item?.completed ?? "")) void save(p.id, r.id, e.target.value, false) }} />
                            <label className="chk-row"><input type="checkbox" checked={!!item?.verified} disabled={!item?.completed} onChange={(e) => save(p.id, r.id, item!.completed, e.target.checked)} /> Verified</label>
                          </>
                        ) : item?.completed ? <span className="muted">Done {fmtDate(item.completed)}, expires {fmtDate(expiresOn(item.completed))}</span> : null}
                      </div>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  )
}
