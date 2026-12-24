import { NextResponse } from "next/server"
import { addFromList } from "@/lib/bulk"
import { hashPassword, seal } from "@/lib/crypto"
import { readDB, writeDB } from "@/lib/db"
import { fail, guard, publicAccount } from "@/lib/session"
import { readSheetLists } from "@/lib/signouts"
import { Account, uid } from "@/lib/types"
import { USERNAME_RULE, cleanUsername, isValidUsername, nameKey, usernameKey } from "@/lib/username"

export async function GET(request: Request) {
  const g = await guard(true)
  if ("res" in g) return g.res
  // ?sheet=names: the sheet's roster, to pick a volunteer's name from.
  if (new URL(request.url).searchParams.get("sheet") === "names") return NextResponse.json((await readSheetLists("names"))?.names ?? [])
  return NextResponse.json((await readDB("accounts")).accounts.map(publicAccount))
}

// Admin: make a volunteer login. Only the root account can turn one into an admin (PATCH).
export async function POST(request: Request) {
  const g = await guard(true)
  if ("res" in g) return g.res
  const b = await request.json().catch(() => ({}))
  // A whole list of names at once (lib/bulk.ts).
  if (typeof b.list === "string") {
    const db = await readDB("accounts")
    const out = addFromList(db.accounts, b.list, !!g.user.root)
    if ("error" in out) return fail(out.error)
    await writeDB(db)
    return NextResponse.json(out, { headers: { "Cache-Control": "no-store" } })
  }
  const name = String(b.name ?? "").trim().slice(0, 100)
  const username = cleanUsername(String(b.username ?? ""))
  const email = String(b.email ?? "").trim().slice(0, 200)
  const password = String(b.password ?? "")

  if (!name) return fail("Enter a name.")
  if (!isValidUsername(username)) return fail(USERNAME_RULE)
  if (password.length < 8 || password.length > 100) return fail("Password must be 8-100 characters.")
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("That email doesn't look right.")

  const db = await readDB("accounts")
  if (db.accounts.some((a) => usernameKey(a.username) === usernameKey(username))) return fail("That username is already taken.")
  if (db.accounts.some((a) => [a.name, a.sheetName ?? ""].some((n) => nameKey(n) === nameKey(name)))) return fail("Another account already has that name.")
  const account: Account = { id: uid(), name, username, email, role: "Volunteer", password: hashPassword(password), secret: seal(password), createdAt: new Date().toISOString() }
  db.accounts.push(account)
  await writeDB(db)
  return NextResponse.json(publicAccount(account))
}
