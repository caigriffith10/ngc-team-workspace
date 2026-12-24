"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { Pill } from "@/components/StatusPill"
import { api } from "@/lib/client"
import { REQUIREMENTS, STATUS_TEXT, complianceStatus } from "@/lib/compliance"
import { fmtDate, fmtHours, hoursFor, semesterOf, totalMinutes } from "@/lib/service"
import { STATUS_LABEL, STATUS_TONE, courseStatus } from "@/lib/status"
import { Account, CompletionSummary, Problem, PublicAccount, Redo, ScheduleDay, ServiceData } from "@/lib/types"

type Summary = { id: string; title: string; required?: boolean }
type Todo = { href: string; text: string }
type Att = ServiceData & { today: string; schedule: ScheduleDay[] }
type Comp = { today: string; people: { id: string; name: string; compliance: NonNullable<Account["compliance"]> }[] }

export default function DashboardHome() {
  const [d, setD] = useState<{ me: PublicAccount; att: Att; comp: Comp; courses: Summary[]; done: CompletionSummary[]; redos: Redo[]; problems: Problem[] } | null>(null)
  const [error, setError] = useState("")

  useEffect(() => {
    ;(async () => {
      const me = await api<PublicAccount>("/api/me")
      const [att, comp, courses, done, redos, problems] = await Promise.all([
        api<Att>("/api/attendance"), api<Comp>("/api/compliance"), api<Summary[]>("/api/courses"), api<CompletionSummary[]>("/api/completions"), api<Redo[]>("/api/redos"),
        me.role === "Admin" ? api<Problem[]>("/api/problems") : Promise.resolve([]),
      ])
      setD({ me, att, comp, courses, done, redos, problems })
    })().catch((e) => setError((e as Error).message))
  }, [])

  if (!d) return <main className="dash-main"><p className="muted">{error || "Loading..."}</p></main>
  const { me, att, comp } = d
  const isAdmin = me.role === "Admin"
  const coming = att.schedule.filter((x) => x.date >= att.today).slice(0, 4)

  const redoIds = new Set(d.redos.map((r) => r.courseId))
  const training = d.courses.filter((c) => c.required).map((c) => ({ ...c, status: courseStatus(d.done, c.id, redoIds.has(c.id)) }))
  const mine = comp.people.find((p) => p.id === me.id)?.compliance ?? {}
  const lines = hoursFor(me.id, att, att.schedule)
  const attended = lines.filter((l) => l.kind === "class")

  // Only things that need someone to act.
  const todo: Todo[] = []
  const add = (n: number, href: string, one: string, many: string) => { if (n) todo.push({ href, text: `${n} ${n === 1 ? one : many}` }) }
  if (isAdmin) {
    add(d.done.filter((c) => c.passed && !c.confirmedAt && !c.deniedAt).length, "/dashboard/instructor-courses?tab=submissions", "submission to approve", "submissions to approve")
    add(att.absences.filter((a) => a.status === "pending").length, "/dashboard/attendance", "absence to review", "absences to review")
    const states = comp.people.flatMap((p) => REQUIREMENTS.map((r) => complianceStatus(p.compliance[r.id], comp.today)))
    add(states.filter((s) => s === "unverified").length, "/dashboard/compliance", "requirement to verify", "requirements to verify")
    add(states.filter((s) => s === "missing" || s === "expired" || s === "expiring").length, "/dashboard/compliance", "requirement missing or expiring", "requirements missing or expiring")
    add(d.problems.filter((p) => !p.done).length, "/dashboard/problems", "technical problem reported", "technical problems reported")
  } else {
    for (const c of training) if (c.status === "todo" || c.status === "notpassed" || c.status === "denied" || c.status === "redo") todo.push({ href: `/dashboard/courses/${c.id}`, text: `Complete "${c.title}"` })
    for (const r of REQUIREMENTS) {
      const s = complianceStatus(mine[r.id], comp.today)
      if (s === "missing" || s === "expired" || s === "expiring") todo.push({ href: "/dashboard/compliance", text: `${r.label}: ${STATUS_TEXT[s].label.toLowerCase()}` })
    }
  }

  const blocks = [
    { href: "/dashboard/instructor-courses", title: "Training", text: isAdmin ? "Build courses, review submissions" : "Your courses and quizzes" },
    { href: "/dashboard/program-guides", title: "Program Guides", text: "Guides and documents" },
    { href: "/dashboard/schedule", title: "Schedule", text: "Class dates" },
    { href: "/dashboard/attendance", title: "Attendance", text: isAdmin ? "Check people in, review absences" : "Your classes and absences" },
    { href: "/dashboard/hours", title: "Service Hours", text: "By semester" },
    { href: "/dashboard/compliance", title: "Compliance", text: "Background check and training" },
    ...(isAdmin ? [{ href: "/dashboard/sign-in", title: "Volunteer sign-in", text: "Sign volunteers in and out" }, { href: "/dashboard/spreadsheet", title: "Instructor management spreadsheet", text: "Opens Google Sheets", newTab: true }, { href: "/dashboard/accounts", title: "Accounts", text: "Logins" }, { href: "/dashboard/problems", title: "Technical problems", text: "Reported by people" }] : []),
    { href: "/dashboard/settings", title: "Settings", text: "Your name and look" },
  ]

  return (
    <main className="dash-main">
      <header className="home-head"><h1>Hello, {me.name.split(/\s+/)[0]}.</h1><span className="role-tag">{me.role}</span></header>

      <h2 className="label-caps">Needs your attention</h2>
      {todo.length === 0 ? <div className="empty-note"><span>Nothing right now.</span></div> : (
        <div className="panel card-pad" style={{ gap: ".5rem" }}>{todo.map((t) => <Link key={t.href + t.text} href={t.href}>{t.text} →</Link>)}</div>
      )}

      <h2 className="label-caps" style={{ marginTop: "1.5rem" }}>Upcoming classes</h2>
      {coming.length === 0 ? <div className="empty-note"><span>No class dates on the schedule yet.</span></div> : (
        <div className="panel card-pad" style={{ gap: ".4rem" }}>
          {coming.map((x) => <div key={x.id}>{fmtDate(x.date)} · {x.title || "Class"} {x.cancelled && <Pill tone="red">Cancelled</Pill>}</div>)}
          {!isAdmin && <div><Link href="/dashboard/attendance" className="btn btn-outline btn-sm">Report an absence</Link></div>}
        </div>
      )}

      {!isAdmin && (
        <>
          <div className="stat-grid" style={{ marginTop: "1.5rem" }}>
            <div className="stat green"><div className="stat-value">{attended.length}</div><div className="stat-label">Classes attended</div></div>
            <div className="stat"><div className="stat-value">{fmtHours(totalMinutes(lines.filter((l) => semesterOf(l.date).key === semesterOf(att.today).key)))}</div><div className="stat-label">{semesterOf(att.today).label}</div></div>
            <div className="stat purple"><div className="stat-value">{fmtHours(totalMinutes(lines))}</div><div className="stat-label">All service hours</div></div>
          </div>
          <h2 className="label-caps" style={{ marginTop: "1.5rem" }}>Assigned training</h2>
          <div className="panel card-pad" style={{ gap: ".4rem" }}>
            {training.length === 0 && <span className="muted">No training assigned.</span>}
            {training.map((c) => <div key={c.id}><Link href={`/dashboard/courses/${c.id}`}>{c.title}</Link> <Pill tone={STATUS_TONE[c.status]}>{STATUS_LABEL[c.status]}</Pill></div>)}
          </div>
          <h2 className="label-caps" style={{ marginTop: "1.5rem" }}>Compliance</h2>
          <div className="panel card-pad" style={{ gap: ".4rem" }}>
            {REQUIREMENTS.map((r) => { const s = STATUS_TEXT[complianceStatus(mine[r.id], comp.today)]; return <div key={r.id}>{r.label} <Pill tone={s.tone}>{s.label}</Pill></div> })}
          </div>
        </>
      )}

      <h2 className="label-caps" style={{ marginTop: "2rem" }}>Go to</h2>
      <div className="blocks3">
        {blocks.map((l) => <Link key={l.href} href={l.href} className="block3" {...("newTab" in l ? { target: "_blank", prefetch: false } : {})}><strong>{l.title}</strong><span className="muted">{l.text}</span><span className="arrow" aria-hidden="true">→</span></Link>)}
      </div>
    </main>
  )
}
