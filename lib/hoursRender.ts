"use client"

// Saves service hours as a PDF: one person (every semester, every day) or everyone (a summary).
// Drawn on a canvas like the report export, so it needs no library.
import { Block, CW, FONT, M, canvasesToPdf, download, header, pairBlock, paint, scratch, space, textBlocks, wrap } from "./canvasDoc"
import { HoursLine, fmtDate, fmtHM, fmtHours, fmtTime, groupBySemester, lineMinutes } from "./service"

const DATE_W = 270, HOURS_W = 190
const safeName = (s: string) => s.replace(/[^\w\- ]+/g, "").replace(/\s+/g, " ").trim().slice(0, 60) || "Volunteer"
const stamp = () => new Date().toLocaleString([], { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })

/** What to write for one entry: a main line and an optional smaller line under it. */
function describe(l: HoursLine): { what: string; extra: string } {
  if (l.kind === "session") {
    const c = l.calc
    const end = l.session.signOut ? fmtTime(l.session.signOut) : c.endTime ? fmtTime(c.endTime) : "?"
    const flags = [c.capped ? `cut off at ${fmtTime(c.endTime)}` : "", c.edited ? "adjusted by admin" : ""].filter(Boolean).join(", ")
    const times = l.session.signIn || l.session.signOut ? `${fmtTime(l.session.signIn) || "?"} – ${end}` : "Checked in by an admin"
    return { what: `${times}${flags ? ` (${flags})` : ""}`, extra: l.note }
  }
  if (l.kind === "adjust") {
    return {
      what: `${l.entry.customDay ? "Custom day" : l.minutes >= 0 ? "Added by admin" : "Subtracted by admin"}${l.entry.note ? `: ${l.entry.note}` : ""}`,
      extra: l.entry.adminDesc ? `Admin Description: ${l.entry.adminDesc}` : "",
    }
  }
  return { what: `Approved request, ${fmtTime(l.request.startTime)} – ${fmtTime(l.request.endTime)}`, extra: l.request.desc }
}

function rowBlock(l: HoursLine): Block {
  const { what, extra } = describe(l)
  const c = scratch()
  const w = CW - DATE_W - HOURS_W - 20
  c.font = `normal 25px ${FONT}`
  const whatLines = wrap(c, what, w)
  c.font = `normal 22px ${FONT}`
  const extraLines = extra ? wrap(c, extra, w) : []
  const h = whatLines.length * 34 + extraLines.length * 30 + 16
  const mins = lineMinutes(l)
  return {
    h,
    draw: (ctx, y) => {
      ctx.textBaseline = "top"
      ctx.font = `normal 24px ${FONT}`; ctx.fillStyle = "#111827"; ctx.textAlign = "left"
      ctx.fillText(fmtDate(l.date), M, y + 6)
      ctx.font = `normal 25px ${FONT}`
      whatLines.forEach((t, i) => ctx.fillText(t, M + DATE_W, y + 6 + i * 34))
      ctx.font = `normal 22px ${FONT}`; ctx.fillStyle = "#6b7280"
      extraLines.forEach((t, i) => ctx.fillText(t, M + DATE_W, y + 6 + whatLines.length * 34 + i * 30))
      ctx.font = `bold 25px ${FONT}`; ctx.fillStyle = "#111827"; ctx.textAlign = "right"
      ctx.fillText(`${mins > 0 ? "" : mins < 0 ? "-" : ""}${fmtHM(Math.abs(mins))}`, M + CW, y + 6)
      ctx.textAlign = "left"
      ctx.fillStyle = "#e5e7eb"; ctx.fillRect(M, y + h - 3, CW, 2)
    },
  }
}

/** Entries that count as hours (pending/denied requests and voided sessions are 0 and left out). */
const counted = (lines: HoursLine[]) => lines.filter((l) => lineMinutes(l) !== 0)

function personBlocks(name: string, role: string, all: HoursLine[]): Block[] {
  const lines = counted(all)
  const total = lines.reduce((t, l) => t + lineMinutes(l), 0)
  const blocks: Block[] = [...header(name, `${role}  ·  generated ${stamp()}`), space(6)]
  blocks.push(pairBlock("Total service hours", `${fmtHM(total)}  (${fmtHours(total)})`, 30, "#111827", 52), space(10))
  if (lines.length === 0) blocks.push(...textBlocks("No hours recorded yet.", 26, "#6b7280"))
  for (const g of groupBySemester(lines)) {
    const head = pairBlock(g.semester.label, fmtHM(g.minutes), 32, "#111827", 56); head.keep = true
    const cols: Block = {
      h: 38,
      draw: (c, y) => {
        c.textBaseline = "top"; c.fillStyle = "#6b7280"; c.font = `bold 20px ${FONT}`; c.textAlign = "left"
        c.fillText("DATE", M, y + 8); c.fillText("DETAILS", M + DATE_W, y + 8)
        c.textAlign = "right"; c.fillText("HOURS", M + CW, y + 8); c.textAlign = "left"
        c.fillStyle = "#9ca3af"; c.fillRect(M, y + 34, CW, 2)
      },
    }
    cols.keep = true
    blocks.push(space(14), head, cols, ...g.lines.map(rowBlock), pairBlock(`${g.semester.label} total`, fmtHM(g.minutes), 24, "#374151", 46), space(8))
  }
  return blocks
}

export async function saveHoursPdf(person: { name: string; role: string }, lines: HoursLine[]) {
  const canvases = paint(personBlocks(person.name, person.role, lines), true, stamp())
  download(canvasesToPdf(canvases), `Service Hours - ${safeName(person.name)}.pdf`)
}

export type PersonHours = { name: string; role: string; lines: HoursLine[] }

/** One page set for everyone: each person's total, with their semester totals underneath. */
export async function saveAllHoursPdf(people: PersonHours[]) {
  const sorted = [...people].sort((a, b) => a.name.localeCompare(b.name))
  let grand = 0
  const blocks: Block[] = [...header("Everyone's service hours", `${sorted.length} volunteers  ·  generated ${stamp()}`), space(8)]
  for (const p of sorted) {
    const lines = counted(p.lines)
    const total = lines.reduce((t, l) => t + lineMinutes(l), 0)
    grand += total
    const sems = groupBySemester(lines).map((g) => `${g.semester.label}: ${fmtHM(g.minutes)}`).join("    ·    ")
    const top = pairBlock(`${p.name}  (${p.role})`, fmtHM(total), 27, "#111827", 44); top.keep = true
    blocks.push(top, ...(sems ? textBlocks(sems, 22, "#6b7280") : textBlocks("No hours yet", 22, "#9ca3af")), { h: 12, draw: (c, y) => { c.fillStyle = "#e5e7eb"; c.fillRect(M, y + 5, CW, 2) } })
  }
  blocks.push(space(10), pairBlock("Everyone together", `${fmtHM(grand)}  (${fmtHours(grand)})`, 30, "#111827", 54))
  download(canvasesToPdf(paint(blocks, true, stamp())), "Service Hours - Everyone.pdf")
}
