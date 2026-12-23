"use client"

import { useState } from "react"
import Modal from "@/components/Modal"
import { api, send } from "@/lib/client"

export default function ProblemButton() {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState("")
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    try { await api("/api/problems", send("POST", { text })); setText(""); setMsg({ ok: true, text: "Thanks. It was sent to the admin." }) }
    catch (x) { setMsg({ ok: false, text: (x as Error).message }) }
  }

  return (
    <div style={{ textAlign: "center", padding: "1.5rem 1rem" }}>
      <button className="link-btn" onClick={() => { setMsg(null); setOpen(true) }}>Report a technical problem</button>
      {open && (
        <Modal title="Report a technical problem" onClose={() => setOpen(false)}>
          {msg && <div className={msg.ok ? "notice" : "notice warn"} style={{ margin: 0 }}>{msg.text}</div>}
          <form onSubmit={submit} style={{ display: "contents" }}>
            <div className="field"><label htmlFor="pb">What went wrong?</label><textarea id="pb" className="input" rows={4} required maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} /></div>
            <div className="modal-actions">
              <button type="button" className="btn btn-outline" onClick={() => setOpen(false)}>Close</button>
              <button type="submit" className="btn btn-green">Send</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
