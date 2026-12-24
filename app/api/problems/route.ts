import { NextResponse } from "next/server"
import { readDB, writeDB } from "@/lib/db"
import { fail, guard } from "@/lib/session"
import { countAttempt } from "@/lib/throttle"
import { uid } from "@/lib/types"

export async function GET() {
  const g = await guard(true)
  if ("res" in g) return g.res
  return NextResponse.json((await readDB("problems")).problems.slice().reverse())
}

// Anyone signed in can report a technical problem, except root: it reads and resolves them.
export async function POST(request: Request) {
  const g = await guard()
  if ("res" in g) return g.res
  if (g.user.root) return fail("The root account reads and resolves reports.", 403)
  const b = await request.json().catch(() => null)
  const text = typeof b?.text === "string" ? b.text.trim().slice(0, 2000) : ""
  if (!text) return fail("Describe the problem.")
  if (!(await countAttempt(await readDB("throttle"), [{ key: `problem:${g.user.id}`, max: 10, windowMs: 24 * 60 * 60_000 }]))) return fail("You've sent several today. Please wait before sending more.", 429)
  const db = await readDB("problems")
  db.problems.push({ id: uid(), at: new Date().toISOString(), userId: g.user.id, name: g.user.name, text, done: false })
  await writeDB(db)
  return NextResponse.json({ ok: true })
}

export async function DELETE() {
  const g = await guard(true)
  if ("res" in g) return g.res
  const db = await readDB("problems")
  db.problems = [] // the merge on save keeps a report sent while this runs
  await writeDB(db)
  return NextResponse.json({ ok: true })
}

export async function PATCH(request: Request) {
  const g = await guard(true)
  if ("res" in g) return g.res
  const b = await request.json().catch(() => null)
  const db = await readDB("problems")
  const p = db.problems.find((x) => x.id === b?.id)
  if (!p) return fail("Report not found.", 404)
  p.done = b.done === true
  await writeDB(db)
  return NextResponse.json({ ok: true })
}
