import { NextResponse } from "next/server"
import { readDB } from "@/lib/db"
import { guard } from "@/lib/session"

// Admin: how many reports nobody has looked at yet (the number in the top-right bubble).
export async function GET() {
  const g = await guard(true)
  if ("res" in g) return g.res
  return NextResponse.json({ unread: (await readDB("reports")).reports.filter((r) => r.status === "new").length })
}
