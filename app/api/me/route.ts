import { NextResponse } from "next/server"
import { readDB, writeDB } from "@/lib/db"
import { fail, guard, permsFor, publicAccount } from "@/lib/session"

export async function GET() {
  const g = await guard()
  if ("res" in g) return g.res
  return NextResponse.json({ ...publicAccount(g.user), permissions: await permsFor(g.user) })
}

// Change your own display name and theme.
export async function PATCH(request: Request) {
  const g = await guard()
  if ("res" in g) return g.res
  const body = await request.json().catch(() => ({}))
  const db = await readDB("accounts")
  const me = db.accounts.find((a) => a.id === g.user.id)!

  if (typeof body.name === "string") {
    const n = body.name.trim().slice(0, 100)
    if (!n) return fail("Enter a name.")
    me.name = n
  }
  if (body.theme === "light" || body.theme === "dark") me.theme = body.theme
  else if (body.theme === "system") delete me.theme
  // "Got it" on the role welcome: remember which role they have now seen explained.
  if (body.ackRole === true) me.seenRole = me.role
  // Usernames and passwords can only be changed by an admin (/api/accounts/[id]).
  await writeDB(db)
  return NextResponse.json(publicAccount(me))
}
