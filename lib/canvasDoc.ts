// Shared by the PDF / photo exports (reports, service hours). A4 pages drawn by hand on a canvas, saved as PDF or PNG.
"use client"

import { jpegPdf } from "./pdf"

export const W = 1240, H = 1754, M = 80, CW = W - 2 * M // A4 at 150 dpi
export const FONT = "Arial, Helvetica, sans-serif"
export type Block = { h: number; keep?: boolean; draw: (c: CanvasRenderingContext2D, y: number) => void }

export const scratch = () => document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D

export function wrap(c: CanvasRenderingContext2D, text: string, maxW: number): string[] {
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
export function textBlocks(text: string, size: number, color: string, weight = "normal", x = M, maxW = CW, lh = Math.round(size * 1.45)): Block[] {
  const c = scratch()
  c.font = `${weight} ${size}px ${FONT}`
  return wrap(c, text, maxW).map((line) => ({
    h: lh,
    draw: (ctx, y) => { ctx.font = `${weight} ${size}px ${FONT}`; ctx.fillStyle = color; ctx.textBaseline = "top"; ctx.fillText(line, x, y + (lh - size) / 2) },
  }))
}
export const space = (h: number): Block => ({ h, draw: () => {} })


/** Lays the blocks onto pages (or one long page for a photo) and draws them. */
export function paint(blocks: Block[], paginate: boolean, saved: string): HTMLCanvasElement[] {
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


export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url; a.download = filename
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** One JPEG per canvas page, packed into a PDF file. */
export function canvasesToPdf(canvases: HTMLCanvasElement[]): Blob {
  const pages = canvases.map((cv) => {
    const b64 = cv.toDataURL("image/jpeg", 0.92).split(",")[1]
    const bin = atob(b64), jpeg = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) jpeg[i] = bin.charCodeAt(i)
    return { jpeg, width: cv.width, height: cv.height }
  })
  return new Blob([jpegPdf(pages) as BlobPart], { type: "application/pdf" })
}

/** A line with text on the left and bold text on the right. */
export function pairBlock(left: string, right: string, size: number, color = "#111827", h = Math.round(size * 1.6)): Block {
  return {
    h,
    draw: (c, y) => {
      c.textBaseline = "top"; c.fillStyle = color
      c.font = `bold ${size}px ${FONT}`; c.textAlign = "left"; c.fillText(left, M, y + (h - size) / 2)
      c.textAlign = "right"; c.fillText(right, M + CW, y + (h - size) / 2); c.textAlign = "left"
    },
  }
}
export const rule = (): Block => ({ h: 20, draw: (c, y) => { c.fillStyle = "#d1d5db"; c.fillRect(M, y + 9, CW, 2) } })
export const header = (title: string, sub: string, kind = "Service Hours"): Block[] => [
  ...textBlocks(`NextGen Coders Team Workspace  ·  ${kind}`, 22, "#6b7280", "bold"), space(10),
  ...textBlocks(title, 44, "#111827", "bold", M, CW, 58), space(4),
  ...textBlocks(sub, 24, "#374151"), space(10), rule(),
]

