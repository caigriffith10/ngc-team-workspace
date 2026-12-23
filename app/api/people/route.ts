import { NextResponse } from "next/server"
import { readDB } from "@/lib/db"
import { guard } from "@/lib/session"

// Volunteers. An admin gets the whole list; a volunteer just gets themselves.
export async function GET() {
  const g = await guard()
  if ("res" in g) return g.res
  return NextResponse.json(
    (await readDB("accounts")).accounts
      .filter((a) => a.role !== "Admin" && (g.user.role === "Admin" || a.id === g.user.id))
      .map((a) => ({ id: a.id, name: a.name, role: a.role })),
  )
}
