import { NextResponse } from "next/server"
import { REQUIREMENTS } from "@/lib/compliance"
import { readDB, writeDB } from "@/lib/db"
import { fail, guard, todayET } from "@/lib/session"

// Admins see and set every volunteer's requirements; a volunteer only sees their own.
export async function GET() {
  const g = await guard()
  if ("res" in g) return g.res
  const isAdmin = g.user.role === "Admin"
  const people = (await readDB("accounts")).accounts
    .filter((a) => a.role !== "Admin" && (isAdmin || a.id === g.user.id))
    .map((a) => ({ id: a.id, name: a.name, compliance: a.compliance ?? {} }))
  return NextResponse.json({ isAdmin, today: todayET(), people })
}

export async function PUT(request: Request) {
  const g = await guard(true)
  if ("res" in g) return g.res
  const b = await request.json().catch(() => null)
  const kind = REQUIREMENTS.find((r) => r.id === b?.kind)?.id
  const completed = typeof b?.completed === "string" ? b.completed : ""
  if (!kind || (completed && (!/^\d{4}-\d{2}-\d{2}$/.test(completed) || Number.isNaN(Date.parse(completed)) || completed > todayET()))) return fail("Pick a completion date that isn't in the future.")
  const db = await readDB("accounts")
  const person = db.accounts.find((a) => a.id === b.userId && a.role !== "Admin")
  if (!person) return fail("Volunteer not found.", 404)
  person.compliance = { ...person.compliance, [kind]: { completed, verified: !!completed && b.verified === true } }
  await writeDB(db)
  return NextResponse.json({ ok: true })
}
