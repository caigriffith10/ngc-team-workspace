import { NextResponse } from "next/server"
import { readDB, writeDB } from "@/lib/db"
import { notify } from "@/lib/notify"
import { fail, guard } from "@/lib/session"

type Ctx = { params: Promise<{ id: string }> }

// Admin: everything about one submission (answers, written responses, uploaded files).
export async function GET(_req: Request, { params }: Ctx) {
  const g = await guard(true)
  if ("res" in g) return g.res
  const { id } = await params
  const db = await readDB("completions", "accounts", "courses")
  const c = db.completions.find((x) => x.id === id)
  if (!c) return fail("Submission not found.", 404)
  const user = db.accounts.find((a) => a.id === c.userId)
  const course = db.courses.find((x) => x.id === c.courseId)
  const confirmer = db.accounts.find((a) => a.id === c.confirmedBy)
  return NextResponse.json({
    completion: { ...c, files: c.files.map(({ data: _data, ...rest }) => rest) }, // file contents come from the download route
    user: user ? { id: user.id, name: user.name, role: user.role } : null,
    course: course ?? null, // includes the answer key, admin only
    confirmedByName: confirmer?.name ?? "",
  })
}

// Admin: confirm that the completion is real, or take the confirmation back.
export async function PATCH(request: Request, { params }: Ctx) {
  const g = await guard(true)
  if ("res" in g) return g.res
  const { id } = await params
  const b = await request.json().catch(() => ({}))
  const db = await readDB("completions", "courses", "notifications")
  const c = db.completions.find((x) => x.id === id)
  if (!c) return fail("Submission not found.", 404)
  const title = db.courses.find((x) => x.id === c.courseId)?.title ?? "a course"
  if (b.action === "confirm") {
    if (!c.passed) return fail("That attempt did not pass, so there's nothing to approve.")
    c.confirmedAt = new Date().toISOString()
    c.confirmedBy = g.user.id
    c.deniedAt = null; c.deniedBy = null; c.denyNote = ""
    notify(db.notifications, c.userId, `Your submission for "${title}" was approved.`)
  } else if (b.action === "deny") {
    if (!c.passed) return fail("That attempt did not pass, so there's nothing to deny.")
    const note = typeof b.note === "string" ? b.note.trim().slice(0, 300) : ""
    c.confirmedAt = null; c.confirmedBy = null
    c.deniedAt = new Date().toISOString(); c.deniedBy = g.user.id; c.denyNote = note
    notify(db.notifications, c.userId, `Your submission for "${title}" was denied. Please redo the course.${note ? ` Note: ${note}` : ""}`)
  } else if (b.action === "unconfirm") {
    c.confirmedAt = null
    c.confirmedBy = null
    c.deniedAt = null; c.deniedBy = null; c.denyNote = ""
    notify(db.notifications, c.userId, `The approval of your "${title}" submission was taken back. It is pending approval again.`)
  } else return fail("Bad action.")
  await writeDB(db)
  return NextResponse.json({ ok: true, confirmedAt: c.confirmedAt })
}
