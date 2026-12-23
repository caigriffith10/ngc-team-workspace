import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { NextResponse } from "next/server"
import { COOKIE_NAME, readSession } from "./auth"
import { readDB } from "./db"
import { Account, PublicAccount } from "./types"

export const publicAccount = ({ password: _pw, ...rest }: Account): PublicAccount => rest

/** The signed-in account, or null. Re-checks the database so deleted accounts and changed passwords lose access immediately. */
export async function getUser(): Promise<Account | null> {
  const s = readSession((await cookies()).get(COOKIE_NAME)?.value)
  if (!s) return null
  const account = (await readDB("accounts")).accounts.find((a) => a.id === s.id)
  // A password change by an admin bumps the account's version, which ends every older session.
  return account && (account.sv ?? 0) === s.v ? account : null
}

export const fail = (error: string, status = 400) => NextResponse.json({ error }, { status })

/** Use at the top of an API route: const g = await guard(); if ("res" in g) return g.res */
export async function guard(adminOnly = false): Promise<{ user: Account } | { res: NextResponse }> {
  const user = await getUser()
  if (!user) return { res: fail("Not signed in.", 401) }
  if (adminOnly && user.role !== "Admin") return { res: fail("Admins only.", 403) }
  return { user }
}

/** Today's date in Georgia time, so "today" doesn't flip at 7pm. */
export function todayET(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date())
}

/** For admin-only PAGES: non-admins are sent back to the dashboard before anything renders. */
export async function requireAdminPage() {
  const user = await getUser()
  if (!user) redirect("/")
  if (user.role !== "Admin") redirect("/dashboard")
}

