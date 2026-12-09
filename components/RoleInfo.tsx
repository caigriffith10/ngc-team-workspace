"use client"

import { useEffect, useState } from "react"
import RoleInfoModal from "@/components/RoleInfoModal"
import { api, send } from "@/lib/client"
import { Me } from "@/lib/types"

/**
 * The (i) button in the top bar, plus the first-visit welcome: when someone's role is new to them
 * (a new account, or an admin moved them) the explanation opens by itself once, then never again for that role.
 */
export default function RoleInfo() {
  const [me, setMe] = useState<Me | null>(null)
  const [open, setOpen] = useState(false)
  const [welcome, setWelcome] = useState(false)
  const [from, setFrom] = useState<string | undefined>()

  useEffect(() => {
    api<Me>("/api/me").then((m) => {
      setMe(m)
      if (m.seenRole !== m.role) { setFrom(m.seenRole); setWelcome(true); setOpen(true) }
    }).catch(() => {})
  }, [])

  function close() {
    setOpen(false)
    if (welcome && me) {
      setWelcome(false)
      api("/api/me", send("PATCH", { ackRole: true })).catch(() => {}) // remembered, so it doesn't show again
    }
  }

  if (!me) return null
  return (
    <>
      <button className="nav-gear nav-info" onClick={() => { setWelcome(false); setOpen(true) }} aria-label={`About your role: ${me.role}`} title={`Your role: ${me.role}`}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9.5" /><line x1="12" y1="11" x2="12" y2="16.5" /><circle cx="12" cy="7.6" r=".6" fill="currentColor" />
        </svg>
      </button>
      {open && <RoleInfoModal role={me.role} permissions={me.permissions} from={welcome ? from : undefined} welcome={welcome} onClose={close} />}
    </>
  )
}
