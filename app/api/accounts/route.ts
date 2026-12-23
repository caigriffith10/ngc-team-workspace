import { NextResponse } from "next/server"
import { hashPassword } from "@/lib/crypto"
import { readDB, writeDB } from "@/lib/db"
import { fail, guard, publicAccount } from "@/lib/session"
import { Account, uid } from "@/lib/types"
import { USERNAME_RULE, cleanUsername, isValidUsername, usernameKey } from "@/lib/username"

export async function GET() {
  const g = await guard(true)
  if ("res" in g) return g.res
  return NextResponse.json((await readDB("accounts")).accounts.map(publicAccount))
}

// Admin: make a volunteer login. There is only ever one admin account.
export async function POST(request: Request) {
  const g = await guard(true)
  if ("res" in g) return g.res
  const b = await request.json().catch(() => ({}))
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
  if (db.accounts.some((a) => a.name.toLowerCase() === name.toLowerCase())) return fail("Another account already has that name.")
  const account: Account = { id: uid(), name, username, email, role: "Volunteer", password: hashPassword(password), createdAt: new Date().toISOString() }
  db.accounts.push(account)
  await writeDB(db)
  return NextResponse.json(publicAccount(account))
}
