"use client"

// Saves one person's attendance as a PDF, condensed into semesters (like the service hours export).
import { Block, CW, FONT, M, canvasesToPdf, download, header, pairBlock, paint, space, textBlocks } from "./canvasDoc"
import { whenLabel } from "./reportView"
import { DayStatus, fmtDate, groupDaysBySemester } from "./service"

const DATE_W = 330, STATUS_W = 220
const safeName = (s: string) => s.replace(/[^\w\- ]+/g, "").replace(/\s+/g, " ").trim().slice(0, 60) || "Volunteer"
const stamp = () => whenLabel(new Date().toISOString())
const pct = (p: number | null) => (p === null ? "n/a" : `${p}%`)

function dayRow(d: DayStatus): Block {
  const h = 46
  return {
    h,
    draw: (c, y) => {
      c.textBaseline = "top"; c.textAlign = "left"
      c.font = `normal 24px ${FONT}`; c.fillStyle = "#111827"
      c.fillText(fmtDate(d.date), M, y + 9)
      c.fillText(d.title || (d.scheduled ? "Class day" : ""), M + DATE_W, y + 9)
      c.font = `bold 24px ${FONT}`; c.fillStyle = d.status === "present" ? "#15803d" : "#b91c1c"; c.textAlign = "right"
      c.fillText(d.status === "present" ? "Present" : "Absent", M + CW, y + 9); c.textAlign = "left"
      c.fillStyle = "#e5e7eb"; c.fillRect(M, y + h - 3, CW, 2)
    },
  }
}

export async function saveAttendancePdf(person: { name: string; role: string }, days: DayStatus[]) {
  const groups = groupDaysBySemester(days)
  const all = groups.flatMap((g) => g.days)
  const present = all.filter((d) => d.status === "present").length
  const absent = all.filter((d) => d.status === "absent").length
  const overall = present + absent ? Math.round((present / (present + absent)) * 100) : null
  const blocks: Block[] = [...header(person.name, `${person.role}  ·  generated ${stamp()}`, "Attendance"), space(6)]
  blocks.push(pairBlock("Overall attendance", pct(overall), 30, "#111827", 52))
  blocks.push(...textBlocks(`${present} present  ·  ${absent} absent`, 24, "#374151"), space(8))
  if (present + absent === 0) blocks.push(...textBlocks("No attendance recorded yet.", 26, "#6b7280"))

  for (const g of groups) {
    const counted = g.days.filter((d) => d.status === "present" || d.status === "absent")
    if (counted.length === 0) continue
    const head = pairBlock(g.semester.label, pct(g.stats.percent), 32, "#111827", 56); head.keep = true
    const sub = textBlocks(`${g.stats.present} present  ·  ${g.stats.absent} absent`, 22, "#6b7280"); sub[sub.length - 1].keep = true
    const cols: Block = {
      h: 38, keep: true,
      draw: (c, y) => {
        c.textBaseline = "top"; c.fillStyle = "#6b7280"; c.font = `bold 20px ${FONT}`; c.textAlign = "left"
        c.fillText("DATE", M, y + 8); c.fillText("CLASS", M + DATE_W, y + 8)
        c.textAlign = "right"; c.fillText("STATUS", M + CW, y + 8); c.textAlign = "left"
        c.fillStyle = "#9ca3af"; c.fillRect(M, y + 34, CW, 2)
      },
    }
    blocks.push(space(14), head, ...sub, cols, ...counted.map(dayRow), space(8))
  }
  download(canvasesToPdf(paint(blocks, true, stamp())), `Attendance - ${safeName(person.name)}.pdf`)
}
