"use client"

import { useId, useMemo, useState } from "react"
import { cleanSearch } from "@/lib/sanitize"

export type Who = { mode: "everyone" | "roles" | "people"; roles: string[]; people: string[] }
export const emptyWho = (): Who => ({ mode: "everyone", roles: [], people: [] })
type Person = { id: string; name: string; role: string }

/** How many people a choice reaches. */
export const whoCount = (who: Who, people: Person[]) =>
  who.mode === "everyone" ? people.length : who.mode === "roles" ? people.filter((p) => who.roles.includes(p.role)).length : who.people.length

/** "Everyone / certain roles / certain people": pick as many roles or people as you like. */
export default function WhoPicker({ people, value, onChange, legend, suffix = "" }: { people: Person[]; value: Who; onChange: (w: Who) => void; legend: string; suffix?: string }) {
  const name = useId()
  const [q, setQ] = useState("")
  const roles = useMemo(() => [...new Set(people.map((p) => p.role))].sort(), [people])
  const shown = q.trim() ? people.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase())) : people
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const count = whoCount(value, people)
  return (
    <fieldset className="grant-who">
      <legend>{legend}</legend>
      <div className="btn-row">
        {([["everyone", "Everyone"], ["roles", "Certain Roles"], ["people", "Certain People"]] as const).map(([m, label]) => (
          <label key={m} className={`theme-option${value.mode === m ? " on" : ""}`} style={{ cursor: "pointer", display: "inline-flex", alignItems: "center" }}>
            <input type="radio" name={name} className="sr-only" checked={value.mode === m} onChange={() => onChange({ ...value, mode: m })} /> {label}
          </label>
        ))}
      </div>
      {value.mode === "roles" && (
        <div className="check-grid">
          {roles.map((r) => <label key={r}><input type="checkbox" checked={value.roles.includes(r)} onChange={() => onChange({ ...value, roles: toggle(value.roles, r) })} /> {r} <span className="muted">({people.filter((p) => p.role === r).length})</span></label>)}
        </div>
      )}
      {value.mode === "people" && (
        <>
          <input className="input" aria-label="Search people" placeholder="Search by name…" value={q} onChange={(e) => setQ(cleanSearch(e.target.value))} style={{ maxWidth: "20rem" }} />
          <div className="check-grid scroll">
            {shown.map((p) => <label key={p.id}><input type="checkbox" checked={value.people.includes(p.id)} onChange={() => onChange({ ...value, people: toggle(value.people, p.id) })} /> {p.name} <span className="muted">· {p.role}</span></label>)}
            {shown.length === 0 && <span className="muted">No one matches.</span>}
          </div>
        </>
      )}
      <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>{count === 0 ? "Nobody chosen yet." : `${count} ${count === 1 ? "person" : "people"}${suffix}.`}</p>
    </fieldset>
  )
}
