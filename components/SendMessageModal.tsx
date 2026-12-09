"use client"

import { useEffect, useState } from "react"
import Modal from "@/components/Modal"
import WhoPicker, { Who, emptyWho, whoCount } from "@/components/WhoPicker"
import { api, send } from "@/lib/client"

type Person = { id: string; name: string; role: string }

/** Admin only: write a message to everyone, some roles, or some people. It shows up under Other in their notifications. */
export default function SendMessageModal({ onClose }: { onClose: () => void }) {
  const [people, setPeople] = useState<Person[] | null>(null)
  const [who, setWho] = useState<Who>(emptyWho())
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [sent, setSent] = useState<number | null>(null)

  useEffect(() => { api<Person[]>("/api/people").then(setPeople).catch((e) => setErr((e as Error).message)) }, [])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setErr(""); setBusy(true)
    try {
      const r = await api<{ sent: number }>("/api/notifications", send("POST", { action: "send", message, target: who }))
      setSent(r.sent)
      window.dispatchEvent(new Event("ngc:notify"))
    } catch (e2) { setErr((e2 as Error).message) } finally { setBusy(false) }
  }

  if (sent !== null) {
    return (
      <Modal title="Message sent" onClose={onClose}>
        <p style={{ margin: 0 }}>Sent to {sent} {sent === 1 ? "person" : "people"}. It shows up under <strong>Other</strong> in their notifications.</p>
        <div className="modal-actions"><button className="btn btn-green" onClick={onClose}>Close</button></div>
      </Modal>
    )
  }

  const count = people ? whoCount(who, people) : 0
  return (
    <Modal title="Send a message" onClose={onClose} wide>
      <p className="muted" style={{ margin: 0 }}>Write a message to as many roles or people as you like. They see it in their notifications, under Other.</p>
      {err && <div className="notice warn" role="alert" style={{ margin: 0 }}>{err}</div>}
      <form style={{ display: "contents" }} onSubmit={submit}>
        <div className="field">
          <label htmlFor="msg-text">Message</label>
          <textarea id="msg-text" className="input" rows={4} required maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} />
          <span className="muted" style={{ fontSize: ".8rem" }}>{message.trim().length}/500</span>
        </div>
        {people ? <WhoPicker people={people} value={who} onChange={setWho} legend="Who gets it" /> : <p className="muted" style={{ margin: 0 }}>Loading people...</p>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
          <button className="btn btn-green" type="submit" disabled={busy || count === 0 || !message.trim()}>{busy ? "Sending..." : "Send message"}</button>
        </div>
      </form>
    </Modal>
  )
}
