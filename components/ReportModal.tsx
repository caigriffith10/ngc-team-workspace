"use client"

import { useRef, useState } from "react"
import Modal from "@/components/Modal"
import { api, send } from "@/lib/client"
import { fmtSize, PickedFile, readReportFile } from "@/lib/clientFiles"
import { FILE_ACCEPT, MAX_REPORT_BYTES, MAX_REPORT_FILES, REPORT_FREQUENCIES, REPORT_KINDS, ReportKind } from "@/lib/types"

// What each kind of report asks for. Required fields are what makes a report something leadership can act on.
const CFG: Record<ReportKind, { where: string; wherePh: string; whereReq: boolean; involved: string | null; involvedReq: boolean; descHint: string; people: boolean; urgentLabel: string }> = {
  app: { where: "Which page or feature?", wherePh: "e.g. Service Hours page", whereReq: true, involved: null, involvedReq: false, descHint: "What were you trying to do, what happened, and what did you expect to happen? Add the steps if you can.", people: false, urgentLabel: "This stops me from doing my work" },
  student: { where: "Where did it happen? (building / class)", wherePh: "", whereReq: true, involved: "Which student(s) are involved?", involvedReq: true, descHint: "Describe what happened as factually as you can: what you saw or heard, and in what order.", people: true, urgentLabel: "This is urgent (someone's safety or something serious that can't wait)" },
  instructor: { where: "Where did it happen? (building / class)", wherePh: "", whereReq: true, involved: "Which instructor(s) is this about?", involvedReq: true, descHint: "Describe what happened as factually as you can: what you saw or heard, and in what order.", people: true, urgentLabel: "This is urgent (someone's safety or something serious that can't wait)" },
  other: { where: "Where or what does this relate to? (optional)", wherePh: "", whereReq: false, involved: "Anyone involved? (optional)", involvedReq: false, descHint: "Tell us what happened and why you are raising it, with as much detail as you can.", people: true, urgentLabel: "This is urgent (something serious that can't wait)" },
}

/** The "Report a problem or concern" form. After it is sent, nothing about it is kept for the sender: no copy, no id, no list. */
export default function ReportModal({ today, onClose }: { today: string; onClose: () => void }) {
  const [kind, setKind] = useState<ReportKind | "">("")
  const [summary, setSummary] = useState("")
  const [date, setDate] = useState(today)
  const [time, setTime] = useState("")
  const [device, setDevice] = useState("")
  const [frequency, setFrequency] = useState("")
  const [frequencyOther, setFrequencyOther] = useState("")
  const [ngc, setNgc] = useState(false)
  const [where, setWhere] = useState("")
  const [involved, setInvolved] = useState("")
  const [description, setDescription] = useState("")
  const [witnesses, setWitnesses] = useState("")
  const [actionsTaken, setActionsTaken] = useState("")
  const [urgent, setUrgent] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [files, setFiles] = useState<PickedFile[]>([])
  const [err, setErr] = useState("")
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const cfg = kind ? CFG[kind] : null
  const total = files.reduce((t, f) => t + f.size, 0)

  async function pick(list: FileList | null) {
    if (!list) return
    setErr("")
    const next = [...files]
    let sum = total
    for (const f of Array.from(list)) {
      if (next.length >= MAX_REPORT_FILES) { setErr(`You can attach up to ${MAX_REPORT_FILES} files.`); break }
      try {
        const p = await readReportFile(f)
        if (sum + p.size > MAX_REPORT_BYTES) { setErr(`Attachments can total ${fmtSize(MAX_REPORT_BYTES)}. "${f.name}" would go over.`); continue }
        next.push(p); sum += p.size
      } catch (e) { setErr((e as Error).message) }
    }
    setFiles(next)
    if (picker.current) picker.current.value = ""
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!kind) { setErr("Choose what kind of report this is."); return }
    setErr(""); setBusy(true)
    try {
      await api("/api/reports", send("POST", { kind, summary, incidentDate: date, incidentTime: time, device, frequency, frequencyOther, ngcRelated: ngc, where, involved, description, witnesses, actionsTaken, urgency: urgent ? "urgent" : "normal", confirmed, files: files.map((f) => ({ name: f.name, data: f.data })) }))
      // Wipe everything from this screen. Nothing is stored in the browser, and there is nothing to look up afterwards.
      setKind(""); setTime(""); setDevice(""); setFrequency(""); setFrequencyOther(""); setNgc(false); setSummary(""); setWhere(""); setInvolved(""); setDescription(""); setWitnesses(""); setActionsTaken(""); setFiles([]); setConfirmed(false); setUrgent(false)
      setDone(true)
    } catch (e2) { setErr((e2 as Error).message) } finally { setBusy(false) }
  }

  if (done) {
    return (
      <Modal title="Thanks for submitting" onClose={onClose}>
        <p style={{ margin: 0 }}>Your report has been sent and will be reviewed by leadership.</p>
        <div className="modal-actions"><button className="btn btn-green" onClick={onClose}>Close</button></div>
      </Modal>
    )
  }

  return (
    <Modal title="Report a problem or concern" onClose={onClose} wide>
      <p className="muted" style={{ margin: 0 }}>Reports go to the admins (upper leadership), along with your name and account so they can follow up. Be specific and stick to what you saw or know. You won&apos;t be able to look this report up afterwards.</p>
      {err && <div className="notice warn" style={{ margin: 0 }} role="alert">{err}</div>}
      <form style={{ display: "contents" }} onSubmit={submit}>
        <fieldset className="grant-who">
          <legend>What is this about?</legend>
          <div className="btn-row">
            {REPORT_KINDS.map((k) => (
              <label key={k.id} className={`theme-option${kind === k.id ? " on" : ""}`} style={{ cursor: "pointer", display: "inline-flex", alignItems: "center" }}>
                <input type="radio" name="rp-kind" className="sr-only" checked={kind === k.id} onChange={() => setKind(k.id)} /> {k.label}
              </label>
            ))}
          </div>
        </fieldset>

        {cfg && (
          <>
            <div className="adjust-form">
              <div className="field grow"><label htmlFor="rp-sum">Short title</label><input id="rp-sum" className="input" required maxLength={120} value={summary} onChange={(e) => setSummary(e.target.value)} /></div>
              <div className="field"><label htmlFor="rp-date">Day it happened</label><input id="rp-date" type="date" className="input" required max={today} value={date} onChange={(e) => setDate(e.target.value)} /></div>
              <div className="field"><label htmlFor="rp-time">Time it happened</label><input id="rp-time" type="time" className="input" required value={time} onChange={(e) => setTime(e.target.value)} /></div>
            </div>
            <div className="field"><label htmlFor="rp-where">{cfg.where}</label><input id="rp-where" className="input" required={cfg.whereReq} maxLength={200} placeholder={cfg.wherePh} value={where} onChange={(e) => setWhere(e.target.value)} /></div>
            {cfg.involved && <div className="field"><label htmlFor="rp-inv">{cfg.involved}</label><input id="rp-inv" className="input" required={cfg.involvedReq} maxLength={300} value={involved} onChange={(e) => setInvolved(e.target.value)} /></div>}
            <div className="field"><label htmlFor="rp-desc">What happened?</label>
              <textarea id="rp-desc" className="input" rows={6} required maxLength={4000} placeholder={cfg.descHint} value={description} onChange={(e) => setDescription(e.target.value)} />
              <span className="muted" style={{ fontSize: ".8rem" }}>{description.trim().length}/4000</span>
            </div>
            {cfg.people ? (
              <div className="row2">
                <div className="field"><label htmlFor="rp-wit">Anyone else who saw it? (optional)</label><input id="rp-wit" className="input" maxLength={300} value={witnesses} onChange={(e) => setWitnesses(e.target.value)} /></div>
                <div className="field"><label htmlFor="rp-act">Anything already done about it? (optional)</label><input id="rp-act" className="input" maxLength={1000} value={actionsTaken} onChange={(e) => setActionsTaken(e.target.value)} /></div>
              </div>
            ) : (
              <div className="row2">
                <div className="field"><label htmlFor="rp-dev">What device and browser are you using? (optional)</label><input id="rp-dev" className="input" maxLength={200} value={device} onChange={(e) => setDevice(e.target.value)} /></div>
                <div className="field"><label htmlFor="rp-freq">How often does it happen? (optional)</label>
                  <select id="rp-freq" className="input" value={frequency} onChange={(e) => setFrequency(e.target.value)}><option value="">Choose…</option>{REPORT_FREQUENCIES.map((f) => <option key={f} value={f}>{f}</option>)}</select>
                </div>
                {frequency === "Other" && (
                  <div className="field" style={{ gridColumn: "1 / -1" }}><label htmlFor="rp-freq-other">Describe how often it happens</label><input id="rp-freq-other" className="input" required maxLength={200} value={frequencyOther} onChange={(e) => setFrequencyOther(e.target.value)} /></div>
                )}
              </div>
            )}

            <div className="field">
              <label htmlFor="rp-files">Photos or files (optional, but they help)</label>
              <input id="rp-files" ref={picker} type="file" className="input" multiple accept={`image/*,${FILE_ACCEPT}`} onChange={(e) => void pick(e.target.files)} />
              <span className="muted" style={{ fontSize: ".8rem" }}>Up to {MAX_REPORT_FILES} files, {fmtSize(MAX_REPORT_BYTES)} total. Large photos are shrunk automatically.</span>
              {files.length > 0 && (
                <ul className="file-list">
                  {files.map((f, i) => (
                    <li key={i}>{f.mime.startsWith("image/") && <img src={f.data} alt="" />}<span>{f.name} <span className="muted">({fmtSize(f.size)})</span></span><button type="button" className="btn btn-danger btn-sm" onClick={() => setFiles(files.filter((_, j) => j !== i))}>Remove</button></li>
                  ))}
                </ul>
              )}
            </div>

            <p className="check-heading">Check all that apply</p>
            <label className="check-line"><input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} /> {cfg.urgentLabel}</label>
            {(kind === "instructor" || kind === "other") && (
              <label className="check-line"><input type="checkbox" required checked={ngc} onChange={(e) => setNgc(e.target.checked)} /> This is NextGen Coders related and not an outside concern.</label>
            )}
            <label className="check-line"><input type="checkbox" required checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> I confirm this report is accurate to the best of my knowledge.</label>
          </>
        )}

        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
          <button className="btn btn-green" type="submit" disabled={busy || !kind}>{busy ? "Sending..." : "Submit report"}</button>
        </div>
      </form>
    </Modal>
  )
}
