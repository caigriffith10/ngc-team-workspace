import { NextResponse } from "next/server"
import { readDB, writeDB } from "@/lib/db"
import { fail, guard } from "@/lib/session"
import { REPORT_STATUSES } from "@/lib/types"

// Admin: move a report to Important or Dismissed (or back to New).
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(true)
  if ("res" in g) return g.res
  const { id } = await params
  const b = await request.json().catch(() => null)
  const status = REPORT_STATUSES.find((s) => s === b?.status)
  if (!status) return fail("Bad request.")
  const db = await readDB("reports")
  const r = db.reports.find((x) => x.id === id)
  if (!r) return fail("Report not found.", 404)
  r.status = status
  r.statusAt = status === "new" ? null : new Date().toISOString()
  r.statusByName = status === "new" ? "" : g.user.name
  await writeDB(db)
  return NextResponse.json({ ok: true })
}
