import { readDB } from "@/lib/db"
import { fileDownload } from "@/lib/files"
import { fail, guard } from "@/lib/session"

// Admin: one attachment from a report. Images open inline, everything else downloads.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  const g = await guard(true)
  if ("res" in g) return g.res
  const { id, fileId } = await params
  const file = (await readDB("reports")).reports.find((r) => r.id === id)?.files.find((f) => f.id === fileId)
  if (!file) return fail("File not found.", 404)
  return fileDownload(file.data, file.name, true)
}
