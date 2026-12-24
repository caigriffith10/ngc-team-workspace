import { NextResponse } from "next/server"
import { readDB, writeDB } from "@/lib/db"
import { fail, guard, publicAccount } from "@/lib/session"
import { nameKey } from "@/lib/username"

export async function GET() {
  const g = await guard()
  if ("res" in g) return g.res
  return NextResponse.json(publicAccount(g.user))
}

// Change your own display name and theme. Usernames and passwords are changed by the admin.
export async function PATCH(request: Request) {
  const g = await guard()
  if ("res" in g) return g.res
  const body = await request.json().catch(() => ({}))
  const db = await readDB("accounts")
  const me = db.accounts.find((a) => a.id === g.user.id)!

  if (typeof body.name === "string") {
    const n = body.name.trim().slice(0, 100)
    if (!n) return fail("Enter a name.")
    if (n !== me.name && db.accounts.some((a) => a.id !== me.id && nameKey(a.name) === nameKey(n))) return fail("Someone else already uses that name.")
    me.name = n
  }
  if (body.theme === "light" || body.theme === "dark") me.theme = body.theme
  else if (body.theme === "system") delete me.theme
  await writeDB(db)
  return NextResponse.json(publicAccount(me))
}
