"use client"

import Link from "next/link"
import { useCallback, useEffect, useRef, useState } from "react"
import SendMessageModal from "@/components/SendMessageModal"
import { api, send } from "@/lib/client"

type Data = {
  sections: { id: string; label: string; count: number; href: string }[]
  items: { id: string; at: string; text: string; read: boolean }[]
  unread: number
  total: number
  showUpdates: boolean
  canSend: boolean
  other: { id: string; at: string; text: string; read: boolean; href?: string }[]
}

const ago = (iso: string) => {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000))
  if (s < 60) return "just now"
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} hr ago`
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} day${Math.floor(s / 86400) === 1 ? "" : "s"} ago`
  return new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" })
}

/**
 * The bell in the top bar, for everyone: a dropdown. Admins (and Senior Leads, for what they can review) see a button per
 * section with how many are waiting; everyone sees a list of what changed on their own account, hours and attendance.
 * The bubble adds the two together.
 */
export default function NotificationBell() {
  const [data, setData] = useState<Data | null>(null)
  const [open, setOpen] = useState(false)
  const [composing, setComposing] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)

  // check = true when the person "opens" things (loads the app, opens the dropdown, comes back to the tab): for the admin the server then
  // tests the spreadsheet and keeps its one problem notice up to date. Routine refreshes (and the refresh after clearing something) don't.
  const refresh = useCallback((check = false) => { api<Data>(`/api/notifications${check ? "?check=1" : ""}`).then(setData).catch(() => {}) }, [])

  useEffect(() => {
    refresh(true)
    const poll = setInterval(() => { if (!document.hidden) refresh(false) }, 90_000)
    const onNotify = () => refresh(false) // other pages say when they changed something
    const onVisible = () => { if (!document.hidden) refresh(true) }
    window.addEventListener("ngc:notify", onNotify)
    document.addEventListener("visibilitychange", onVisible)
    return () => { clearInterval(poll); window.removeEventListener("ngc:notify", onNotify); document.removeEventListener("visibilitychange", onVisible) }
  }, [refresh])

  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false) }
    document.addEventListener("mousedown", away)
    document.addEventListener("keydown", esc)
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc) }
  }, [open])

  async function mark(body: Record<string, unknown>) {
    try { await api("/api/notifications", send("POST", body)); refresh(false) } catch { /* not worth interrupting anyone for */ }
  }
  // Clicking a notification clears it (the list is refreshed from the server).
  const dismiss = (id: string) => { void mark({ action: "dismiss", id }) }

  const total = data?.total ?? 0
  return (
    <div className="notif-wrap" ref={wrap}>
      <button className="nav-bell" aria-haspopup="true" aria-expanded={open} aria-label={total ? `Notifications: ${total} new` : "Notifications"} title="Notifications" onClick={() => { setOpen((v) => !v); refresh(true) }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
        {total > 0 && <span className="nav-badge" aria-hidden="true">{total > 99 ? "99+" : total}</span>}
      </button>

      {open && (
        <div className="notif-panel" role="region" aria-label="Notifications">
          <div className="notif-head">
            <span>Notifications</span>
            <span className="notif-tools">
              {data && data.unread > 0 && <button onClick={() => mark({ action: "readAll" })}>Mark all read</button>}
              {data && data.items.length + data.other.length > 0 && <button onClick={() => mark({ action: "clear" })}>Clear all</button>}
            </span>
          </div>

          {data && data.sections.length > 0 && (
            <>
              <div className="notif-label">Waiting for you</div>
              {data.sections.map((s) => (
                <Link key={s.id} href={s.href} className="notif-row" onClick={() => setOpen(false)}>
                  <span>{s.label}</span>
                  <span className={`notif-count${s.count > 0 ? " on" : ""}`}>{s.count}</span>
                </Link>
              ))}
            </>
          )}

          {data?.showUpdates !== false && (
            <div className="notif-label notif-label-row"><span>Account updates</span>{data && data.items.length > 0 && <button onClick={() => mark({ action: "clear", section: "updates" })}>Clear</button>}</div>
          )}
          {!data && <div className="notif-empty">Loading...</div>}
          {data && data.showUpdates && data.items.length === 0 && <div className="notif-empty">Nothing new. You&apos;re all caught up.</div>}
          {data?.items.map((n) => (
            <button key={n.id} className={`notif-item${n.read ? "" : " unread"}`} onClick={() => dismiss(n.id)} title="Click to clear">
              {n.text}
              <time dateTime={n.at}>{ago(n.at)}</time>
            </button>
          ))}

          <div className="notif-label notif-label-row"><span>Other</span>{data && data.other.length > 0 && <button onClick={() => mark({ action: "clear", section: "other" })}>Clear</button>}</div>
          {data && data.other.length === 0 && <div className="notif-empty">{data.canSend ? "Nothing here. Spreadsheet problems and low attendance alerts show up here." : "No messages."}</div>}
          {data?.other.map((n) => n.href
            ? <Link key={n.id} href={n.href} className="notif-item unread" onClick={() => { dismiss(n.id); setOpen(false) }}>{n.text}<time dateTime={n.at}>{ago(n.at)}</time></Link>
            : (
              <button key={n.id} className={`notif-item${n.read ? "" : " unread"}`} onClick={() => dismiss(n.id)} title="Click to clear">
                <span className="notif-from">Message from admin</span>
                {n.text}
                <time dateTime={n.at}>{ago(n.at)}</time>
              </button>
            ))}

          {data?.canSend && <button className="notif-send" onClick={() => { setOpen(false); setComposing(true) }}>✉ Send a message to people</button>}
        </div>
      )}
      {composing && <SendMessageModal onClose={() => setComposing(false)} />}
    </div>
  )
}
