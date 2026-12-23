import { NextResponse } from "next/server"
import { getFile, putFile } from "./db"
import { FILE_REF } from "./types"
import { parseDataUrl } from "./validate"

/** The file's contents, whether it is stored on its own or (older data) inline. */
export const resolveData = async (data: string) => (FILE_REF.test(data) ? ((await getFile(data))?.data ?? "") : data)
/** Moves inline contents into their own record and returns what to keep in its place. */
export const externalize = async (data: string, owner: string, shared: boolean) => (data.startsWith("data:") ? putFile({ data, owner, shared }) : data)

/** Sends a stored data-URL file as a download. Only allow-listed types ever get here (see ALLOWED_MIMES). */
export function fileDownload(data: string, name: string, inline = false): NextResponse {
  const info = parseDataUrl(data)
  if (!info) return NextResponse.json({ error: "File is not available." }, { status: 404 })
  const body = Buffer.from(data.slice(data.indexOf(";base64,") + 8), "base64")
  const safe = name.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "download"
  return new NextResponse(body, {
    headers: {
      "Content-Type": info.mime,
      // Images may show inline (admin report viewer); everything else is always a download. Types are allow-listed: no html/svg.
      "Content-Disposition": `${inline && /^image\/(png|jpeg|webp|gif)$/.test(info.mime) ? "inline" : "attachment"}; filename="${safe}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  })
}
