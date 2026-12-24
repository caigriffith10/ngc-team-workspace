// A tiny PDF writer: one JPEG image per page. Enough to save a rendered report as a real .pdf file with no library.
export type PdfPage = { jpeg: Uint8Array; width: number; height: number }

export function jpegPdf(pages: PdfPage[], pageW = 595.28, pageH = 841.89): Uint8Array {
  const enc = new TextEncoder()
  const chunks: Uint8Array[] = []
  const offsets: number[] = []
  let len = 0
  const push = (b: Uint8Array | string) => { const u = typeof b === "string" ? enc.encode(b) : b; chunks.push(u); len += u.length }
  const obj = (n: number, body: string | (() => void)) => {
    offsets[n] = len
    push(`${n} 0 obj\n`)
    if (typeof body === "string") push(body); else body()
    push("endobj\n")
  }

  push("%PDF-1.4\n")
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>\n")
  obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + 3 * i} 0 R`).join(" ")}] >>\n`)
  pages.forEach((p, i) => {
    const page = 3 + 3 * i, content = 4 + 3 * i, image = 5 + 3 * i
    obj(page, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 ${image} 0 R >> >> /Contents ${content} 0 R >>\n`)
    const draw = `q ${pageW} 0 0 ${pageH} 0 0 cm /Im0 Do Q`
    obj(content, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream\n`)
    obj(image, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`)
      push(p.jpeg)
      push("\nendstream\n")
    })
  })
  const total = 3 + 3 * pages.length
  const xref = len
  push(`xref\n0 ${total}\n0000000000 65535 f \n`)
  for (let n = 1; n < total; n++) push(`${String(offsets[n]).padStart(10, "0")} 00000 n \n`)
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)

  const out = new Uint8Array(len)
  let at = 0
  for (const c of chunks) { out.set(c, at); at += c.length }
  return out
}
