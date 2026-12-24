import { NextResponse } from "next/server"
import { readDB, writeDB } from "@/lib/db"
import { fail, guard, todayET } from "@/lib/session"
import { planImport, readSheetLists } from "@/lib/signouts"
import { uid } from "@/lib/types"
import { sanitizeSchedule, scheduleChanged } from "@/lib/validate"

// Everyone signed in sees the schedule.
export async function GET() {
  const g = await guard()
  if ("res" in g) return g.res
  return NextResponse.json((await readDB("schedule")).schedule)
}

// Admin: compare with the sheet's "Import Dates" column; with { publish, remove } apply it for everyone.
// Only upcoming days that came from the sheet are ever removed: past and hand-added days stay.
export async function POST(request: Request) {
  const g = await guard(true)
  if ("res" in g) return g.res
  const body = await request.json().catch(() => null)
  const lists = await readSheetLists("schedule")
  if (!lists?.dates) return fail("Couldn't read the spreadsheet. Check that it is connected (VOLUNTEER_SHEET_URL).")
  const sheet = lists.dates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
  const bad = lists.bad ?? []
  const db = await readDB("schedule")
  const { add, gone } = planImport(db.schedule, sheet, bad, todayET())
  if (Array.isArray(body?.publish)) {
    const chosen = add.filter((d) => body.publish.includes(d))
    const drop = new Set(gone.filter((d) => Array.isArray(body.remove) && body.remove.includes(d.date)).map((d) => d.id))
    db.schedule = sanitizeSchedule([...db.schedule.filter((d) => !drop.has(d.id)), ...chosen.map((date) => ({ id: uid(), date, title: "", startTime: "09:00", endTime: "12:00", location: "", notes: "", fromSheet: true }))])
    await writeDB(db)
  }
  return NextResponse.json({ add, bad, remove: gone.map((d) => d.date), days: db.schedule })
}

// Admin: replace the whole schedule (the editor sends every day).
export async function PUT(request: Request) {
  const g = await guard(true)
  if ("res" in g) return g.res
  const body = await request.json().catch(() => null)
  // A bad request must never wipe the schedule.
  if (!Array.isArray(body?.days)) return fail("Bad request.")
  const db = await readDB("schedule")
  // Saving an old screen would erase what was added since.
  if (scheduleChanged(body.was, db.schedule)) return fail("The schedule changed since you opened it. Nothing was saved: reload the page, then make your change again.", 409)
  db.schedule = sanitizeSchedule(body.days)
  if (db.schedule.length !== body.days.length) return fail("Every day needs a date (500 days at most). Nothing was saved.")
  await writeDB(db)
  return NextResponse.json(db.schedule)
}
