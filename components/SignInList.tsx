"use client"

import { useEffect, useState } from "react"
import { api } from "@/lib/client"

type Row = { date: string; name: string; grade: string; role: string; timeIn: string; timeOut: string; hours: string }

export default function SignInList() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState("")
  useEffect(() => { api<Row[]>("/api/signins").then(setRows).catch((e) => setError(e.message)) }, [])

  return (
    <>
      <h2 className="label-caps" style={{ marginTop: "1.5rem" }}>Hours from the spreadsheet</h2>
      {error && <p className="muted">{error}</p>}
      {rows && (
        <div className="panel table-wrap">
          <table className="table">
            <thead><tr><th>Date</th><th>Name</th><th>Grade</th><th>Role</th><th>Time in</th><th>Time out</th><th>Hours</th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={7} className="muted center">Nothing yet. Hours arrive after 5 PM on class day.</td></tr>}
              {rows.map((r, i) => <tr key={i}><td>{r.date}</td><td>{r.name}</td><td>{r.grade}</td><td>{r.role}</td><td>{r.timeIn}</td><td>{r.timeOut || "—"}</td><td>{r.hours}</td></tr>)}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
