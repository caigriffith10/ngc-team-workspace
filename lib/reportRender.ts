"use client"

// Draws one report onto a canvas (white page, black text, photos embedded) and saves it as a PDF or a PNG photo.
// Drawn by hand instead of "screenshotting" the page, so it looks the same every time and needs no library.
import { jpegPdf } from "./pdf"
import { reportFacts, whenLabel } from "./reportView"
import { ReportSummary, reportKindLabel } from "./types"

const W = 1240, H = 1754, M = 80, CW = W - 2 * M // A4 at 150 dpi
const FONT = "Arial, Helvetica, sans-serif"
type Block = { h: number; keep?: boolean; draw: (c: CanvasRenderingContext2D, y: number) => void }
export type LoadedImage = { name: string; bmp: ImageBitmap }

const scratch = () => document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D

function wrap(c: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const lines: string[] = []
  for (const para of text.split(/\r?\n/)) {
    let line = ""
    for (const word of para.split(/\s+/).filter(Boolean)) {
      // a single very long word (a URL) is broken by letter
      let w = word
      while (c.measureText(w).width > maxW) {
        let cut = w.length - 1
        while (cut > 1 && c.measureText(w.slice(0, cut)).width > maxW) cut--
        if (line) { lines.push(line); line = "" }
        lines.push(w.slice(0, cut)); w = w.slice(cut)
      }
      const test = line ? `${line} ${w}` : w
      if (c.measureText(test).width > maxW && line) { lines.push(line); line = w } else line = test
    }
    lines.push(line)
  }
  return lines
}

/** Text as one block per line, so a page break never cuts through a line. */
function textBlocks(text: string, size: number, color: string, weight = "normal", x = M, maxW = CW, lh = Math.round(size * 1.45)): Block[] {
  const c = scratch()
  c.font = `${weight} ${size}px ${FONT}`
  return wrap(c, text, maxW).map((line) => ({
    h: lh,
    draw: (ctx, y) => { ctx.font = `${weight} ${size}px ${FONT}`; ctx.fillStyle = color; ctx.textBaseline = "top"; ctx.fillText(line, x, y + (lh - size) / 2) },
  }))
}
const space = (h: number): Block => ({ h, draw: () => {} })

function buildBlocks(r: ReportSummary, images: LoadedImage[]): Block[] {
  const blocks: Block[] = []
  blocks.push(...textBlocks("NextGen Coders Team Workspace  ·  Report", 22, "#6b7280", "bold"), space(10))
  blocks.push(...textBlocks(r.summary, 44, "#111827", "bold", M, CW, 58), space(8))
  blocks.push(...textBlocks([reportKindLabel(r.kind), r.urgency === "urgent" ? "URGENT" : "", r.status === "important" ? `Important${r.statusByName ? ` (marked by ${r.statusByName})` : ""}` : r.status === "dismissed" ? `Dismissed${r.statusByName ? ` by ${r.statusByName}` : ""}` : "New (not yet reviewed)"].filter(Boolean).join("   ·   "), 26, r.urgency === "urgent" ? "#b91c1c" : "#374151", "bold"), space(14))
  blocks.push({ h: 3, draw: (c, y) => { c.fillStyle = "#d1d5db"; c.fillRect(M, y, CW, 2) } }, space(16))

  const LABEL_W = 330
  for (const f of reportFacts(r)) {
    const sc = scratch(); sc.font = `normal 26px ${FONT}`
    const lines = wrap(sc, f.value, CW - LABEL_W - 20)
    const lh = 38
    blocks.push({
      h: lines.length * lh + 6,
      draw: (c, y) => {
        c.textBaseline = "top"
        c.font = `bold 22px ${FONT}`; c.fillStyle = "#6b7280"; c.fillText(f.label.toUpperCase(), M, y + 6)
        c.font = `normal 26px ${FONT}`; c.fillStyle = "#111827"
        lines.forEach((l, i) => c.fillText(l, M + LABEL_W, y + i * lh + 3))
      },
    })
  }

  blocks.push(space(20))
  const head = textBlocks("What happened", 30, "#111827", "bold"); head[head.length - 1].keep = true
  blocks.push(...head, space(6), ...textBlocks(r.description, 27, "#1f2937", "normal", M, CW, 40))

  const others = r.files.filter((f) => !f.mime.startsWith("image/"))
  if (r.files.length) {
    blocks.push(space(24))
    const ah = textBlocks(`Attachments (${r.files.length})`, 30, "#111827", "bold"); ah[ah.length - 1].keep = true
    blocks.push(...ah, space(8))
    for (const img of images) {
      const scale = Math.min(CW / img.bmp.width, 700 / img.bmp.height, 1)
      const w = Math.round(img.bmp.width * scale), h = Math.round(img.bmp.height * scale)
      const cap = textBlocks(img.name, 22, "#6b7280"); cap[cap.length - 1].keep = true
      blocks.push({
        h: h + 12, keep: false,
        draw: (c, y) => { c.drawImage(img.bmp, M, y, w, h); c.strokeStyle = "#d1d5db"; c.lineWidth = 2; c.strokeRect(M, y, w, h) },
      }, ...cap, space(14))
    }
    const shownNames = new Set(images.map((i) => i.name))
    // non-image files (and any photo that couldn't be loaded) can't be embedded: list them by name
    const missing = [...others, ...r.files.filter((f) => f.mime.startsWith("image/") && !shownNames.has(f.name))]
    for (const f of missing) blocks.push(...textBlocks(`•  ${f.name}  (${Math.max(1, Math.round(f.size / 1000))} KB, not embedded)`, 24, "#374151"))
  }
  return blocks
}

/** Lays the blocks onto pages (or one long page for a photo) and draws them. */
function paint(blocks: Block[], paginate: boolean, saved: string): HTMLCanvasElement[] {
  const pages: { b: Block; y: number }[][] = [[]]
  let y = M
  blocks.forEach((b, i) => {
    const need = b.h + (b.keep && blocks[i + 1] ? blocks[i + 1].h : 0)
    if (paginate && y + need > H - M - 20 && y > M) { pages.push([]); y = M }
    pages[pages.length - 1].push({ b, y })
    y += b.h
  })
  return pages.map((items, pi) => {
    const canvas = document.createElement("canvas")
    canvas.width = W
    canvas.height = paginate ? H : Math.max(400, y + M)
    const c = canvas.getContext("2d") as CanvasRenderingContext2D
    c.fillStyle = "#ffffff"; c.fillRect(0, 0, canvas.width, canvas.height)
    for (const { b, y: by } of items) b.draw(c, by)
    c.font = `normal 20px ${FONT}`; c.fillStyle = "#9ca3af"; c.textBaseline = "top"
    c.fillText(paginate ? `Saved ${saved}   ·   Page ${pi + 1} of ${pages.length}` : `Saved ${saved}`, M, canvas.height - 50)
    return canvas
  })
}

/** Fetches the report's photos (admin only route). createImageBitmap avoids the page's image CSP. */
export async function loadReportImages(r: ReportSummary): Promise<LoadedImage[]> {
  const out: LoadedImage[] = []
  for (const f of r.files.filter((x) => x.mime.startsWith("image/"))) {
    try {
      const res = await fetch(`/api/reports/${r.id}/files/${f.id}`)
      if (res.ok) out.push({ name: f.name, bmp: await createImageBitmap(await res.blob()) })
    } catch { /* skip a photo that can't be read */ }
  }
  return out
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url; a.download = filename
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
const baseName = (r: ReportSummary) => `Report - ${reportKindLabel(r.kind)} - ${r.incidentDate} - ${r.summary}`.replace(/[^\w\- ]+/g, "").replace(/\s+/g, " ").trim().slice(0, 90)

export async function saveReportPdf(r: ReportSummary) {
  const images = await loadReportImages(r)
  const canvases = paint(buildBlocks(r, images), true, whenLabel(new Date().toISOString()))
  const pages = canvases.map((cv) => {
    const b64 = cv.toDataURL("image/jpeg", 0.92).split(",")[1]
    const bin = atob(b64), jpeg = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) jpeg[i] = bin.charCodeAt(i)
    return { jpeg, width: cv.width, height: cv.height }
  })
  download(new Blob([jpegPdf(pages) as BlobPart], { type: "application/pdf" }), baseName(r) + ".pdf")
}

export async function saveReportPhoto(r: ReportSummary) {
  const images = await loadReportImages(r)
  const [canvas] = paint(buildBlocks(r, images), false, whenLabel(new Date().toISOString()))
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"))
  if (!blob) throw new Error("Couldn't make the photo. The report may have too many large pictures.")
  download(blob, baseName(r) + ".png")
}
