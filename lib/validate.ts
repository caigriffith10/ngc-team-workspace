import { plainToHtml, sanitizeHtml } from "./sanitize"
import { ALLOWED_MIMES, FILE_REF, Block, Course, CoursePage, Guide, GuideFile, MAX_FILE_BYTES, Question, ScheduleDay, SubmittedFile, isProgramId, uid } from "./types"
import { youtubeEmbedUrl } from "./video"

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "")

/** Checks a base64 data URL against the allowed file types and size. Returns null if it isn't acceptable. */
export function parseDataUrl(src: unknown): { mime: string; size: number } | null {
  if (typeof src !== "string" || !src.startsWith("data:")) return null
  const cut = src.indexOf(";base64,")
  if (cut < 0) return null
  const mime = src.slice(5, cut).toLowerCase()
  const b64 = src.slice(cut + 8)
  if (!ALLOWED_MIMES[mime] || !/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) return null
  const size = Math.floor((b64.length * 3) / 4) - (b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0)
  if (size <= 0 || size > MAX_FILE_BYTES) return null
  return { mime, size }
}

/** Type and size of a course or guide file: read from inline data, or (for a stored file) from what the editor sent. */
const fileInfo = (f: any, data: string) => (!FILE_REF.test(data) ? parseDataUrl(data) : ALLOWED_MIMES[f?.mime] ? { mime: String(f.mime), size: Math.max(0, Number(f.size) || 0) } : null)

export function cleanQuestion(q: any): Question | null {
  const question = str(q?.question, 500).trim()
  const raw: string[] = Array.isArray(q?.options) ? q.options.slice(0, 12).map((o: unknown) => str(o, 300).trim()) : []
  const rawCorrect: number[] = (Array.isArray(q?.correct) ? q.correct : [q?.correct]).map(Number).filter((n: number) => Number.isInteger(n))
  // Drop blank options but keep "correct" pointing at the same answers.
  const keep = raw.map((o, i) => (o ? i : -1)).filter((i) => i >= 0)
  const options = keep.map((i) => raw[i])
  let correct = [...new Set(rawCorrect.map((c) => keep.indexOf(c)).filter((i) => i >= 0))].sort((a, b) => a - b)
  const multi = q?.multi === true || correct.length > 1
  if (!multi) correct = correct.slice(0, 1)
  if (!question || options.length < 2 || options.length > 6 || correct.length === 0) return null
  return { id: str(q?.id, 20) || uid(), question, options, correct, multi }
}

export function cleanBlock(b: any): Block | null {
  const id = str(b?.id, 20) || uid()
  switch (b?.type) {
    case "text": {
      const html = typeof b.html === "string" ? b.html : plainToHtml(str(b.text, 20000))
      return { id, type: "text", html: sanitizeHtml(html) }
    }
    case "image": {
      const src = str(b.src, 2_800_000)
      const ok = /^data:image\/(png|jpeg|webp|gif);base64,/.test(src) || /^https:\/\//.test(src) || /^\/api\/files\/[0-9a-f-]{36}$/.test(src)
      return { id, type: "image", src: ok ? src : "", alt: str(b.alt, 300), caption: str(b.caption, 500) }
    }
    case "video": {
      const url = str(b.url, 500)
      return { id, type: "video", url: youtubeEmbedUrl(url) ? url : "" }
    }
    case "file": {
      const data = typeof b.data === "string" ? b.data : ""
      const info = fileInfo(b, data)
      if (!info) return null
      return { id, type: "file", name: str(b.name, 200).trim() || "document", mime: info.mime, size: info.size, data }
    }
    case "quiz": {
      const questions = (Array.isArray(b.questions) ? b.questions : []).slice(0, 50).map(cleanQuestion).filter(Boolean) as Question[]
      const p = Math.round(Number(b.passPercent))
      const passPercent = b.passPercent != null && b.passPercent !== "" && Number.isFinite(p) ? Math.min(100, Math.max(1, p)) : undefined
      return { id, type: "quiz", title: str(b.title, 200), questions, ...(passPercent !== undefined && { passPercent }) }
    }
    case "upload":
      return { id, type: "upload", prompt: str(b.prompt, 500) }
    case "response":
      return { id, type: "response", prompt: str(b.prompt, 500) }
    default:
      return null
  }
}

/** A whole number of minutes from 1 to 600, or null. */
const cleanMinutes = (v: unknown): number | null => {
  const n = Number(v)
  return v !== null && v !== "" && Number.isFinite(n) && n > 0 ? Math.min(Math.round(n), 600) : null
}

/** A role that no longer exists (Officer, Senior Lead...) stays while its box is still ticked, so hidden content doesn't open to everyone by accident. */
const keptRoles = (input: unknown, have: readonly string[], valid: string[]) =>
  [...new Set((Array.isArray(input) ? input : []).filter((r): r is string => valid.includes(r as string) || have.includes(r as string)))]

/** Rebuilds a course from untrusted input, keeping only known fields and sane sizes. */
export function sanitizeCourse(input: any, existing: Course, validRoles: string[]): Course {
  const pages: CoursePage[] = (Array.isArray(input?.pages) ? input.pages : []).slice(0, 50).map((p: any) => ({
    id: str(p?.id, 20) || uid(),
    title: str(p?.title, 200),
    blocks: (Array.isArray(p?.blocks) ? p.blocks : []).slice(0, 100).map(cleanBlock).filter(Boolean) as Block[],
  }))
  const t = Number(input?.minMinutes)
  const assigned = (Array.isArray(input?.assignedTo) ? input.assignedTo : []).filter((x: unknown) => typeof x === "string").slice(0, 500)
  return {
    ...existing,
    title: str(input?.title, 200).trim() || "Untitled course",
    type: str(input?.type, 100).trim(),
    program: isProgramId(input?.program) ? input.program : "",
    description: str(input?.description, 2000),
    estMinutes: cleanMinutes(input?.estMinutes),
    minMinutes: Number.isFinite(t) && t > 0 ? Math.min(Math.round(t), 600) : null,
    published: input?.published === true,
    roles: keptRoles(input?.roles, existing.roles, validRoles) as Course["roles"],
    assignedTo: [...new Set<string>(assigned)],
    pages: pages.length ? pages : [{ id: uid(), title: "Page 1", blocks: [] }],
    updatedAt: new Date().toISOString(),
  }
}

/** A learner's uploaded file: same rules as documents. */
export function cleanSubmittedFile(f: any, blockId: string): SubmittedFile | null {
  const data = typeof f?.data === "string" ? f.data : ""
  const info = parseDataUrl(data)
  if (!info) return null
  return { blockId, name: str(f?.name, 200).trim() || "upload", mime: info.mime, size: info.size, data }
}

export function cleanGuideFile(f: any, existing?: GuideFile[]): GuideFile | null {
  const kept = existing?.find((e) => e.id === f?.id)
  if (kept && !f?.data) return { ...kept, name: str(f?.name, 200).trim() || kept.name }
  const data = typeof f?.data === "string" ? f.data : ""
  const info = fileInfo(f, data)
  if (!info) return null
  return { id: str(f?.id, 20) || uid(), name: str(f?.name, 200).trim() || "document", mime: info.mime, size: info.size, data }
}

export function sanitizeGuide(input: any, existing: Guide, validRoles: string[]): Guide {
  const files = (Array.isArray(input?.files) ? input.files : []).slice(0, 20).map((f: any) => cleanGuideFile(f, existing.files)).filter(Boolean) as GuideFile[]
  return {
    ...existing,
    title: str(input?.title, 200).trim() || "Untitled guide",
    program: isProgramId(input?.program) ? input.program : "",
    summary: str(input?.summary, 400),
    html: sanitizeHtml(str(input?.html, 120000), 120000),
    files,
    roles: keptRoles(input?.roles, existing.roles, validRoles) as Guide["roles"],
    assignedTo: (Array.isArray(input?.assignedTo) ? input.assignedTo : []).filter((x: unknown, i: number, a: unknown[]) => typeof x === "string" && a.indexOf(x) === i).slice(0, 500).map((x: string) => x.slice(0, 40)),
    updatedAt: new Date().toISOString(),
  }
}

/** Learners must never receive the answer key. */
export function stripAnswers(c: Course): Course {
  return {
    ...c,
    pages: c.pages.map((p) => ({
      ...p,
      blocks: p.blocks.map((b) => (b.type === "quiz" ? { ...b, questions: b.questions.map((q) => ({ ...q, correct: [] })) } : b)),
    })),
  }
}

const isRealDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d + "T00:00:00Z")) && new Date(d + "T00:00:00Z").toISOString().slice(0, 10) === d
const cleanTime = (t: unknown) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(str(t, 8).trim())
  return m && +m[1] < 24 && +m[2] < 60 ? `${m[1].padStart(2, "0")}:${m[2]}` : ""
}

export function cleanScheduleDay(d: any): ScheduleDay | null {
  const date = str(d?.date, 10).trim()
  if (!isRealDate(date)) return null
  return {
    id: str(d?.id, 20) || uid(), date, title: str(d?.title, 200).trim(), startTime: cleanTime(d?.startTime),
    endTime: cleanTime(d?.endTime), cancelled: d?.cancelled === true, fromSheet: d?.fromSheet === true, location: str(d?.location, 200).trim(), notes: str(d?.notes, 500).trim(),
  }
}

/** Rebuilds the whole schedule from untrusted input, sorted by date. */
export function sanitizeSchedule(input: unknown): ScheduleDay[] {
  const list = Array.isArray(input) ? input : []
  return (list.slice(0, 500).map(cleanScheduleDay).filter(Boolean) as ScheduleDay[]).sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
}

/** True when the stored schedule is not the one an editor started from. Ids are ignored. */
export function scheduleChanged(was: unknown, now: unknown): boolean {
  const plain = (list: unknown) => JSON.stringify(sanitizeSchedule(list).map(({ id: _, ...day }) => day))
  return plain(was) !== plain(now)
}

