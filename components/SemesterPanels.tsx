"use client"

import { useState } from "react"
import { semesterOf } from "@/lib/service"

export type SemSection = { key: string; label: string; entries: number; summary: string; body: React.ReactNode }

/** Sections split up by semester. Each is a panel you can open. Only the current semester starts open: past semesters always start condensed to one line. */
export default function SemesterPanels({ sections, nowDate, empty }: { sections: SemSection[]; nowDate: string; empty: string }) {
  const [openKeys, setOpenKeys] = useState<Record<string, boolean>>({})
  const current = semesterOf(nowDate).key
  if (sections.length === 0) return <div className="panel"><p className="muted center" style={{ padding: "2rem 1rem", margin: 0 }}>{empty}</p></div>
  return (
    <div className="sem-list">
      {sections.map((s) => {
        const open = openKeys[s.key] ?? s.key === current
        return (
          <section key={s.key} className="panel sem">
            <button className="sem-head" aria-expanded={open} onClick={() => setOpenKeys((o) => ({ ...o, [s.key]: !open }))}>
              <span className="sem-chev" aria-hidden="true">{open ? "▾" : "▸"}</span>
              <span className="sem-name">{s.label}{s.key === current && <span className="chip">Current</span>}</span>
              <span className="muted sem-count">{s.entries} {s.entries === 1 ? "entry" : "entries"}</span>
              <strong className="sem-total">{s.summary}</strong>
            </button>
            {open && <div className="table-wrap">{s.body}</div>}
          </section>
        )
      })}
    </div>
  )
}
