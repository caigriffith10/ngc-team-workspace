import { NextResponse } from "next/server"
import { readDB, writeDB } from "@/lib/db"
import { notify } from "@/lib/notify"
import { fail, guard } from "@/lib/session"

// Admins see every Redo; everyone else sees only their own.
export async function GET() {
  const g = await guard()
  if ("res" in g) return g.res
  const all = (await readDB("redos")).redos
  return NextResponse.json(g.user.role === "Admin" ? all : all.filter((r) => r.userId === g.user.id))
}

// Admin: mark (redo: true, with an optional note) or clear (redo: false) a Redo.
export async function POST(request: Request) {
  const g = await guard(true)
  if ("res" in g) return g.res
  const b = await request.json().catch(() => ({}))
  const db = await readDB("redos", "accounts", "courses", "notifications")
  const person = db.accounts.find((a) => a.id === b.userId)
  if (!person || person.role === "Admin") return fail("Person not found.", 404)
  const course = db.courses.find((c) => c.id === b.courseId)
  if (!course) return fail("Course not found.", 404)

  db.redos = db.redos.filter((r) => !(r.userId === b.userId && r.courseId === b.courseId))
  if (b.redo === true) {
    db.redos.push({ userId: b.userId, courseId: b.courseId, note: String(b.note ?? "").slice(0, 300), createdAt: new Date().toISOString() })
  }
  notify(db.notifications, person.id, b.redo === true ? `You were asked to redo the course "${course.title}".${b.note ? ` Note: ${String(b.note).slice(0, 200)}` : ""}` : `The redo request for "${course.title}" was cleared.`)
  await writeDB(db)
  return NextResponse.json({ ok: true })
}
