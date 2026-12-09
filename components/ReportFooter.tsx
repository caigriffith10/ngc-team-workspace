"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState } from "react"
import ReportModal from "@/components/ReportModal"

/** The report buttons at the bottom of the main Dashboard page only. Admins can read reports but not send them. */
export default function ReportFooter({ isAdmin }: { isAdmin: boolean }) {
  const [open, setOpen] = useState(false)
  if (usePathname() !== "/dashboard") return null
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date())
  return (
    <footer className="report-foot">
      {isAdmin
        ? <Link href="/dashboard/reports" className="btn btn-outline btn-sm">View submitted reports</Link>
        : (
          <>
            <button className="btn btn-outline btn-sm" onClick={() => setOpen(true)}>Report a problem or concern</button>
            <small className="muted">For raising a concern about a student, the app, or an instructor.</small>
          </>
        )}
      {open && <ReportModal today={today} onClose={() => setOpen(false)} />}
    </footer>
  )
}
