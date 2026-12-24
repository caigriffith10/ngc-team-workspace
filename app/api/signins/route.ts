import { NextResponse } from "next/server"
import { fail, guard } from "@/lib/session"
import { readSignOuts } from "@/lib/signouts"

// Admin only: the rows of the sheet's "Service Hours" tab. Only these fields are passed on.
export async function GET() {
  const g = await guard(true)
  if ("res" in g) return g.res
  if (!process.env.VOLUNTEER_SHEET_URL) return fail("The instructor sign-in form isn't connected yet (VOLUNTEER_SHEET_URL).", 503)
  const text = (v: unknown) => String(v ?? "").slice(0, 100)
  const rows = await readSignOuts()
  if (!rows) return fail("Couldn't read the sign-in form, so new hours aren't being added. Check VOLUNTEER_SHEET_URL and its key.", 502)
  return NextResponse.json(rows.slice(0, 500).map((r) => ({
    date: text(r.date), name: text(r.name), grade: text(r.grade), role: text(r.role), timeIn: text(r.timeIn), timeOut: text(r.signOut), hours: text(r.hours),
  })))
}
