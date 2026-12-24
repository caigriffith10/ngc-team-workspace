"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { Pill } from "@/components/StatusPill"
import { api } from "@/lib/client"
import { ABSENCE_URL, STUDENT_SIGN_IN_URL, VOLUNTEER_SIGN_IN_URL, fmtDate, todayET } from "@/lib/service"
import { STATUS_LABEL, STATUS_TONE, courseStatus } from "@/lib/status"
import { CompletionSummary, PublicAccount, Redo, ScheduleDay } from "@/lib/types"

type Summary = { id: string; title: string; required?: boolean }

export default function DashboardHome() {
  const [d, setD] = useState<{ me: PublicAccount; days: ScheduleDay[]; courses: Summary[]; done: CompletionSummary[]; redos: Redo[] } | null>(null)
  const [error, setError] = useState("")

  useEffect(() => {
    ;(async () => {
      const [me, days, courses, done, redos] = await Promise.all([
        api<PublicAccount>("/api/me"), api<ScheduleDay[]>("/api/schedule"), api<Summary[]>("/api/courses"), api<CompletionSummary[]>("/api/completions"), api<Redo[]>("/api/redos"),
      ])
      setD({ me, days, courses, done, redos })
    })().catch((e) => setError((e as Error).message))
  }, [])

  if (!d) return <main className="dash-main"><p className="muted">{error || "Loading..."}</p></main>
  const { me, days } = d
  const isAdmin = me.role === "Admin"
  const today = todayET()
  const coming = days.filter((x) => x.date >= today).slice(0, 4)

  const redoIds = new Set(d.redos.map((r) => r.courseId))
  const training = d.courses.filter((c) => c.required).map((c) => ({ ...c, status: courseStatus(d.done, c.id, redoIds.has(c.id)) }))

  const blocks = [
    { href: "/dashboard/instructor-courses", title: "Training", text: isAdmin ? "Build courses, review submissions" : "Your courses and quizzes" },
    { href: "/dashboard/program-guides", title: "Program Guides", text: "Guides and documents" },
    { href: "/dashboard/schedule", title: "Schedule", text: "Class dates" },
    { href: "/dashboard/hours", title: "Service Hours", text: "By semester" },
    ...(isAdmin ? [{ href: "/dashboard/accounts", title: "Accounts", text: "Logins" }, { href: "/dashboard/problems", title: "Technical problems", text: "Reported by people" }] : []),
    { href: "/dashboard/settings", title: "Settings", text: "Your name and look" },
    // Spreadsheet links stay at the very bottom.
    ...(isAdmin ? [] : [{ href: ABSENCE_URL, title: "Report Absence", text: "Report an absence", newTab: true }]),
    { href: STUDENT_SIGN_IN_URL, title: "Student Sign-In", text: "Sign students in", newTab: true },
    ...(isAdmin ? [{ href: VOLUNTEER_SIGN_IN_URL, title: "Volunteer Sign-In", text: "Sign volunteers in and out", newTab: true }, { href: "/dashboard/spreadsheet", title: "Instructor Management Spreadsheet", text: "Opens Google Sheets", newTab: true }] : []),
  ]

  return (
    <main className="dash-main">
      <header className="home-head"><h1>Hello, {me.name.split(/\s+/)[0]}.</h1><span className="role-tag">{me.root ? "Root" : me.role}</span></header>

      <h2 className="label-caps">Upcoming classes</h2>
      {coming.length === 0 ? <div className="empty-note"><span>No class dates on the schedule yet.</span></div> : (
        <div className="panel card-pad" style={{ gap: ".4rem" }}>
          {coming.map((x) => <div key={x.id}>{fmtDate(x.date)} · {x.title || "Class"} {x.cancelled && <Pill tone="red">Cancelled</Pill>}</div>)}
        </div>
      )}

      {!isAdmin && (
        <>
          <h2 className="label-caps" style={{ marginTop: "1.5rem" }}>Assigned training</h2>
          <div className="panel card-pad" style={{ gap: ".4rem" }}>
            {training.length === 0 && <span className="muted">No training assigned.</span>}
            {training.map((c) => <div key={c.id}><Link href={`/dashboard/courses/${c.id}`}>{c.title}</Link> <Pill tone={STATUS_TONE[c.status]}>{STATUS_LABEL[c.status]}</Pill></div>)}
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
