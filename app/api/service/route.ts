import { NextResponse } from "next/server"
import { readDB, writeDB } from "@/lib/db"
import { accountDenial, clearReviewed, nowET, pruneReviewed, semesterOf, toMin, toSessions } from "@/lib/service"
import { fail, guard, todayET } from "@/lib/session"
import { applySignOuts, readSignOuts } from "@/lib/signouts"
import { Account, uid } from "@/lib/types"
import { nameKey, usernameKey } from "@/lib/username"

const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^\d{2}:\d{2}$/
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "")
const dateOk = (d: unknown): d is string => typeof d === "string" && DATE.test(d) && !Number.isNaN(Date.parse(d))

/** Gives the spreadsheet's hours to their accounts, then returns every class day as a "session". */
async function load(fromSheet = true) {
  const rows = fromSheet ? await readSignOuts() : [] // fetched before reading, so the save below starts from fresh data
  const db = await readDB("accounts", "schedule", "service")
  const filled = applySignOuts(db.service.checkins, db.accounts, rows ?? [])
  if (pruneReviewed(db.service) || filled) await writeDB(db) // also clears requests reviewed over 100 days ago
  return { db, rows, sessions: toSessions(db.service.checkins, db.accounts, db.schedule) }
}

// Hours can be fixed for volunteers and for admins who teach (your own, or anyone's for the root). The root login isn't a person.
const hasHours = (actor: Account, a: Account) => !a.root && !accountDenial(actor, a)

// Service hours. Admins get everyone; a volunteer gets only their own.
export async function GET() {
  const g = await guard()
  if ("res" in g) return g.res
  const isAdmin = g.user.role === "Admin"
  const me = g.user.id
  const { db, rows, sessions } = await load()
  const svc = db.service
  const keep = <T extends { userId: string }>(list: T[]) => (isAdmin ? list : list.filter((r) => r.userId === me))
  const mineRec = <T,>(o: Record<string, T>) => (isAdmin ? o : Object.fromEntries(Object.entries(o).filter(([k]) => k.startsWith(me + "|"))))

  // Names on the sheet that match no account, so the admin can assign them on the Accounts page.
  const known = new Set(db.accounts.map((a) => nameKey(a.sheetName || a.name)))
  const users = new Set(db.accounts.map((a) => usernameKey(a.username)))
  const stray = isAdmin ? (rows ?? []).filter((r) => !known.has(nameKey(r.name)) && !users.has(usernameKey(r.username ?? ""))).map((r) => ({ key: `|${r.name}|${r.date}`, userId: "", name: r.name, date: r.date, signIn: "", signOut: "", minutes: 0 })) : []
  const connected = rows !== null // a sheet that was never set up gets no warning; a broken one does

  return NextResponse.json({
    isAdmin, meId: me, meName: g.user.name, now: nowET(),
    people: db.accounts.filter((a) => (isAdmin ? hasHours(g.user, a) : a.id === me && a.role !== "Admin")).map((a) => ({ id: a.id, name: a.name, role: a.role })),
    sheet: connected ? { connected: true } : { connected: false, message: isAdmin ? "The spreadsheet couldn't be read." : "" },
    sessions: [...keep(sessions), ...stray],
    service: {
      // A volunteer sees what happened to their own records, never who made the change.
      entries: keep(svc.entries).map((e) => (isAdmin ? e : { ...e, byName: "" })),
      requests: keep(svc.requests).map((r) => (isAdmin ? r : { ...r, decidedByName: "" })),
      notes: mineRec(svc.notes),
      overrides: isAdmin ? svc.overrides : Object.fromEntries(Object.entries(mineRec(svc.overrides)).map(([k, o]) => [k, { ...o, byName: "" }])),
      cutoffTime: svc.cutoffTime,
    },
  })
}

export async function POST(request: Request) {
  const g = await guard()
  if ("res" in g) return g.res
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!b || typeof b.action !== "string") return fail("Bad request.")
  const action = b.action
  const isAdmin = g.user.role === "Admin"
  const { db, sessions } = await load(false) // the screen already read the sheet; a button shouldn't wait on Google
  const svc = db.service
  const today = todayET()
  const now = new Date().toISOString()
  const me = g.user.id
  const byName = g.user.name
  const staff = db.accounts.filter((a) => hasHours(g.user, a))
  const personOk = (id: unknown) => staff.some((a) => a.id === id)
  const done = async () => { await writeDB(db); return NextResponse.json({ ok: true }) }

  // ----- volunteers -----
  if (action === "request-hours") {
    if (isAdmin) return fail("Admins can add hours directly.")
    const startTime = text(b.startTime, 5), endTime = text(b.endTime, 5), desc = text(b.desc, 1000)
    if (!dateOk(b.date) || b.date > today) return fail("Pick the day you worked (not a future day).")
    if (!TIME.test(startTime) || !TIME.test(endTime)) return fail("Enter your start and end times.")
    const minutes = (toMin(endTime) ?? 0) - (toMin(startTime) ?? 0)
    if (minutes <= 0) return fail("The end time must be after the start time.")
    if (minutes > 16 * 60) return fail("That's more than 16 hours. Split it into separate days.")
    if (!desc) return fail("Describe what you did (required for missing hours).")
    if (svc.requests.filter((r) => r.userId === me && r.status === "pending").length >= 20) return fail("You have too many pending requests. Wait for an admin to review them.")
    svc.requests.push({ id: uid(), userId: me, date: b.date, startTime, endTime, minutes, desc, status: "pending", approvedMinutes: null, adminNote: "", createdAt: now, decidedAt: null, decidedByName: "" })
    return done()
  }
  if (action === "cancel-request") {
    const i = svc.requests.findIndex((r) => r.id === b.id && r.userId === me && r.status === "pending")
    if (i < 0) return fail("Only your own pending requests can be cancelled.")
    svc.requests.splice(i, 1)
    return done()
  }
  if (action === "set-note") {
    const key = text(b.key, 200)
    if (!key || !(isAdmin || key.startsWith(me + "|"))) return fail("You can only describe your own sessions.")
    const note = text(b.note, 1000)
    if (note) svc.notes[key] = note
    else delete svc.notes[key]
    return done()
  }

  // ----- admins only -----
  if (!isAdmin) return fail("Admins only.", 403)
  const request_ = svc.requests.find((r) => r.id === b.id)
  switch (action) {
    case "clear-reviewed":
      clearReviewed(svc)
      return done()
    case "adjust-hours": {
      const minutes = Math.round(Number(b.minutes))
      if (!personOk(b.userId)) return fail("Pick a person.")
      if (!dateOk(b.date)) return fail("Pick a date.")
      if (!Number.isFinite(minutes) || minutes === 0 || Math.abs(minutes) > 1000 * 60) return fail("Enter how many hours to add or subtract.")
      svc.entries.push({ id: uid(), userId: b.userId as string, date: b.date, minutes, note: text(b.note, 500), byName, createdAt: now })
      return done()
    }
    case "delete-entry":
      svc.entries = svc.entries.filter((e) => e.id !== b.id)
      return done()
    case "override-session": {
      const key = text(b.key, 200)
      if (!key) return fail("Bad request.")
      if (b.void === true) svc.overrides[key] = { minutes: null, void: true, byName, at: now }
      else {
        const minutes = Math.round(Number(b.minutes))
        if (!Number.isFinite(minutes) || minutes < 0 || minutes > 24 * 60) return fail("Enter between 0 and 24 hours.")
        svc.overrides[key] = { minutes, void: false, byName, at: now }
      }
      return done()
    }
    case "clear-override":
      delete svc.overrides[text(b.key, 200)]
      return done()
    case "decide-hours": {
      if (!request_) return fail("That request no longer exists.")
      if (b.decision === "approve") {
        const minutes = b.minutes === undefined || b.minutes === null ? request_.minutes : Math.round(Number(b.minutes))
        if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 24 * 60) return fail("Enter between a minute and 24 hours.")
        request_.status = "approved"; request_.approvedMinutes = minutes
      } else if (b.decision === "deny") { request_.status = "denied"; request_.approvedMinutes = null }
      else return fail("Bad request.")
      request_.adminNote = text(b.adminNote, 500); request_.decidedAt = now; request_.decidedByName = byName
      return done()
    }
    case "reopen-hours":
      if (!request_) return fail("That request no longer exists.")
      request_.status = "pending"; request_.approvedMinutes = null; request_.decidedAt = null; request_.decidedByName = ""
      return done()
    case "remove-request":
      if (!request_) return fail("That request no longer exists.")
      svc.requests = svc.requests.filter((r) => r !== request_)
      return done()
    case "remove-semester-hours": {
      if (!personOk(b.userId)) return fail("Pick a person.")
      const key = text(b.semester, 10)
      if (!/^\d{4}-[0-2]$/.test(key)) return fail("Pick a semester.")
      const inSem = (r: { userId: string; date: string }) => r.userId === b.userId && semesterOf(r.date).key === key
      svc.entries = svc.entries.filter((e) => !inSem(e))
      svc.requests = svc.requests.filter((r) => !inSem(r))
      for (const s of sessions) if (inSem(s)) svc.overrides[s.key] = { minutes: null, void: true, byName, at: now }
      return done()
    }
    case "set-cutoff": {
      const t = text(b.time, 5)
      if (t !== "" && !(TIME.test(t) && (toMin(t) as number) < 1440)) return fail("Enter a valid time.")
      svc.cutoffTime = t
      return done()
    }
    case "grant-hours": {
      // "Add custom day": the same hours to everyone, to some roles, or to some people, for a reason.
      const who = (b.target ?? {}) as { mode?: string; roles?: unknown[]; people?: unknown[] }
      const ids = staff.filter((a) => who.mode === "everyone" || (who.mode === "roles" && who.roles?.includes(a.role)) || (who.mode === "people" && who.people?.includes(a.id))).map((a) => a.id)
      const minutes = Math.round(Number(b.hours) * 60)
      const why = text(b.why, 120), adminDesc = text(b.adminDesc, 1000)
      if (!dateOk(b.date) || b.date > today) return fail("Pick the day (today or earlier).")
      if (!why) return fail("Give a reason.")
      if (adminDesc.length < 5) return fail("Write the Admin Description (volunteers will see it).")
      if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 24 * 60) return fail("Enter between a few minutes and 24 hours.")
      if (ids.length === 0) return fail("Choose who gets the hours.")
      for (const userId of ids) svc.entries.push({ id: uid(), userId, date: b.date, minutes, note: why, adminDesc, customDay: true, byName, createdAt: now })
      return done()
    }
  }
  return fail("Unknown action.")
}
