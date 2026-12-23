import { NextResponse } from "next/server"
import { readDB, writeDB } from "@/lib/db"
import { externalize } from "@/lib/files"
import { fail, guard } from "@/lib/session"
import { ASSIGNABLE_ROLES, canSeeGuide } from "@/lib/types"
import { sanitizeGuide } from "@/lib/validate"

type Ctx = { params: Promise<{ id: string }> }

// File contents are not sent here (each file has its own download address).
const lite = <T extends { files: { data: string }[] }>(x: T) => ({ ...x, files: x.files.map(({ data: _d, ...f }) => f) })

export async function GET(_req: Request, { params }: Ctx) {
  const g = await guard()
  if ("res" in g) return g.res
  const { id } = await params
  const guide = (await readDB("guides")).guides.find((x) => x.id === id)
  if (!guide || !canSeeGuide(guide, g.user, g.user.role === "Admin")) return fail("Guide not found.", 404)
  return NextResponse.json(lite(guide))
}

export async function PUT(request: Request, { params }: Ctx) {
  const g = await guard(true)
  if ("res" in g) return g.res
  const { id } = await params
  const db = await readDB("guides")
  const idx = db.guides.findIndex((x) => x.id === id)
  if (idx === -1) return fail("Guide not found.", 404)
  const body = await request.json().catch(() => null)
  if (!body) return fail("Bad request.")
  if (body.updatedAt !== db.guides[idx].updatedAt) return fail("Someone changed this guide after you opened it. Copy anything new you typed, then reload the page.", 409)
  const next = sanitizeGuide(body, db.guides[idx], ASSIGNABLE_ROLES)
  for (const f of next.files) f.data = await externalize(f.data, g.user.id, true)
  db.guides[idx] = next
  await writeDB(db)
  return NextResponse.json(lite(next)) // not db.guides[idx]: saving can shift positions
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const g = await guard(true)
  if ("res" in g) return g.res
  const { id } = await params
  const db = await readDB("guides")
  const guide = db.guides.find((x) => x.id === id)
  if (!guide) return fail("Guide not found.", 404)
  db.guides = db.guides.filter((x) => x.id !== id)
  await writeDB(db)
  return NextResponse.json({ ok: true })
}
