import { getFile } from "@/lib/db"
import { fileDownload } from "@/lib/files"
import { fail, guard } from "@/lib/session"

// Course and guide content. The id is random and only shown to people who can see that course or guide.
// Private uploads (submissions, reports) are never served here: they have their own admin-only routes.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard()
  if ("res" in g) return g.res
  const file = await getFile(`file:${(await params).id}`)
  if (!file?.shared) return fail("File not found.", 404)
  return fileDownload(file.data, new URL(request.url).searchParams.get("name") ?? "file", true)
}
