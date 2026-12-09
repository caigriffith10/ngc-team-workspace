// Shared by the browser and the server. No Node imports here.
//
// THE ONE PLACE THAT KNOWS THE SPREADSHEET'S LAYOUT.
// The real column layout isn't final yet, so this reader guesses from the header row. When the
// format is decided, only this file needs to change: everything else works with RawSession / RawAtt.
//
// What it understands today (header names are matched loosely, any order):
//   Long format  - one row per sign-in:  Name | Email | Date | Sign In | Sign Out | Status
//                  (Date may be missing if Sign In / Sign Out hold a full date-time like "12/8/2026 3:05 PM")
//   Wide format  - one row per person, one column per class day (header = the date), cells = Present / Absent
// A sheet can have both kinds of columns. Apps Script links may return CSV or JSON (rows or objects).
import { parseCsv } from "./csv"
import type { AttStatus } from "./types"

export type RawSession = { name: string; email: string; date: string; signIn: string; signOut: string }
export type RawAtt = { name: string; email: string; date: string; status: AttStatus }

const pad = (n: number) => String(n).padStart(2, "0")

/** "3:05 PM", "15:05", "3:05:12 pm" -> "15:05". Returns "" if it isn't a time. */
export function parseTime(v: string): string {
  const m = /(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])?\.?m?\.?/i.exec(v.trim())
  if (!m) return ""
  let h = Number(m[1])
  const min = Number(m[2])
  const ap = m[3]?.toLowerCase()
  if (ap === "p" && h < 12) h += 12
  if (ap === "a" && h === 12) h = 0
  if (h > 23 || min > 59) return ""
  return `${pad(h)}:${pad(min)}`
}

/** "2026-12-08", "12/8/2026", "12/8/26", "Dec 8, 2026" -> "2026-12-08". Returns "" if it isn't a date. */
export function parseDate(v: string): string {
  const s = v.trim()
  let m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s)
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`
  m = /(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(s)
  if (m) return `${m[3].length === 2 ? "20" + m[3] : m[3]}-${pad(+m[1])}-${pad(+m[2])}`
  m = /([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/.exec(s)
  if (m) {
    const mo = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(m[1].slice(0, 3).toLowerCase())
    if (mo >= 0) return `${m[3]}-${pad(mo + 1)}-${pad(+m[2])}`
  }
  return ""
}

export function parseStatus(v: string): AttStatus | "" {
  const s = v.trim().toLowerCase()
  if (!s) return ""
  if (/^(present|here|yes|y|p|✓|✔|attended|on time|late|came)\b/.test(s)) return "present"
  if (/^(absent|no|n|a|✗|✘|x|missed|did not|away|excused|excuse)\b/.test(s)) return "absent"
  return ""
}

/** CSV text, or JSON from an Apps Script (array of rows, array of objects, or { rows | values | data }), to a table of strings. */
export function textToRows(text: string): string[][] {
  const t = text.trim()
  if (t.startsWith("[") || t.startsWith("{")) {
    try {
      let j: unknown = JSON.parse(t)
      if (j && !Array.isArray(j)) {
        const o = j as Record<string, unknown>
        j = o.rows ?? o.values ?? o.data ?? o.records ?? j
      }
      if (Array.isArray(j) && j.length) {
        if (Array.isArray(j[0])) return (j as unknown[][]).map((r) => r.map((c) => String(c ?? "")))
        if (typeof j[0] === "object" && j[0]) {
          const keys = [...new Set((j as Record<string, unknown>[]).flatMap((o) => Object.keys(o)))]
          return [keys, ...(j as Record<string, unknown>[]).map((o) => keys.map((k) => String(o[k] ?? "")))]
        }
      }
    } catch { /* not JSON: fall through to CSV */ }
  }
  return parseCsv(text)
}

export type Parsed = { sessions: RawSession[]; attendance: RawAtt[] }

export function parseSheet(rows: string[][]): Parsed {
  const out: Parsed = { sessions: [], attendance: [] }
  if (rows.length < 2) return out
  const h = rows[0].map((x) => x.trim())
  const find = (re: RegExp) => h.findIndex((x) => re.test(x))
  const nameCol = find(/name|instructor|volunteer/i)
  const emailCol = find(/e-?mail/i)
  const dateCol = find(/^(class )?(date|day)\b/i)
  const inCol = find(/sign(ed)?[\s_-]*in|time[\s_-]*in|clock[\s_-]*in|check[\s_-]*in|arriv|^start/i)
  const outCol = find(/sign(ed)?[\s_-]*out|time[\s_-]*out|clock[\s_-]*out|check[\s_-]*out|depart|^end/i)
  const statusCol = find(/status|attendance|present/i)
  const cell = (r: string[], c: number) => (c >= 0 ? (r[c] ?? "").trim() : "")

  // Wide format: header cells that are dates.
  const dateCols = h.map((x, i) => ({ i, d: i === dateCol ? "" : parseDate(x) })).filter((x) => x.d && x.i !== nameCol && x.i !== emailCol)

  for (const r of rows.slice(1)) {
    const name = cell(r, nameCol)
    const email = cell(r, emailCol)
    if (!name && !email) continue

    if (inCol >= 0 || outCol >= 0) {
      const inRaw = cell(r, inCol)
      const outRaw = cell(r, outCol)
      const date = parseDate(cell(r, dateCol)) || parseDate(inRaw) || parseDate(outRaw)
      const signIn = parseTime(inRaw)
      if (date && signIn) {
        out.sessions.push({ name, email, date, signIn, signOut: parseTime(outRaw) })
        if (statusCol < 0) out.attendance.push({ name, email, date, status: "present" })
      }
    }
    if (statusCol >= 0 && dateCol >= 0) {
      const date = parseDate(cell(r, dateCol))
      const status = parseStatus(cell(r, statusCol))
      if (date && status) out.attendance.push({ name, email, date, status })
    }
    for (const { i, d } of dateCols) {
      const status = parseStatus(cell(r, i))
      if (status) out.attendance.push({ name, email, date: d, status })
    }
  }
  return out
}
