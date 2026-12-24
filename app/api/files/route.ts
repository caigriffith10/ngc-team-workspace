import { NextResponse } from "next/server"
import { putFile, readDB } from "@/lib/db"
import { fail, guard } from "@/lib/session"
import { countAttempt } from "@/lib/throttle"
import { parseDataUrl } from "@/lib/validate"

// Upload one file. Sending files one at a time keeps every save under the host's request size limit.
export async function POST(request: Request) {
  const g = await guard()
  if ("res" in g) return g.res
  const data = (await request.json().catch(() => null))?.data
  if (!parseDataUrl(data)) return fail("That file isn't an allowed type, or is over 3 MB.")
  const shared = g.user.role === "Admin"
  // Files are kept for good, so a volunteer gets far fewer: 100 an hour could fill the database.
  if (!(await countAttempt(await readDB("throttle"), [{ key: `upload:${g.user.id}`, max: shared ? 100 : 10, windowMs: 60 * 60_000 }]))) return fail("Too many uploads. Wait an hour and try again.", 429)
  return NextResponse.json({ ref: await putFile({ data, owner: g.user.id, shared }) })
}
