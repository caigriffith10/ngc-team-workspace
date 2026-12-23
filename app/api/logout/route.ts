import { NextResponse } from "next/server"
import { COOKIE_NAME } from "@/lib/auth"
import { readDB, writeDB } from "@/lib/db"
import { getUser } from "@/lib/session"

// Signing out ends every session of the account, so a copied cookie stops working too.
export async function POST() {
  const user = await getUser()
  if (user) {
    const db = await readDB("accounts")
    const account = db.accounts.find((a) => a.id === user.id)
    if (account) account.sv = (account.sv ?? 0) + 1
    await writeDB(db)
  }
  const res = NextResponse.json({ ok: true })
  res.cookies.set(COOKIE_NAME, "", { httpOnly: true, path: "/", maxAge: 0 })
  return res
}
