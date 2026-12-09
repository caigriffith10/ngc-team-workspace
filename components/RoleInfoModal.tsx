"use client"

import Modal from "@/components/Modal"
import { roleInfo } from "@/lib/roleInfo"
import { Permission } from "@/lib/types"

/** "a Volunteer", "an Officer", and no article for "In Training". */
const withArticle = (role: string) => (role === "In Training" ? role : `${/^[aeiou]/i.test(role) ? "an" : "a"} ${role}`)

/** What a role is for, what it can do and what it can't. `welcome` = the first-time version, shown after a role is given or changed. */
export default function RoleInfoModal({ role, permissions, from, welcome, onClose }: { role: string; permissions: Permission[]; from?: string; welcome?: boolean; onClose: () => void }) {
  const info = roleInfo(role, permissions)
  return (
    <Modal title={role === "Admin" ? (welcome ? "Welcome to the admin account" : "The admin account") : welcome ? (from ? `You're now ${withArticle(role)}` : `Welcome! You're ${withArticle(role)}`) : `Your role: ${role}`} onClose={onClose}>
      {info.warning && <div className="notice warn" style={{ margin: 0 }} role="alert"><strong>Keep this login private.</strong> {info.warning}</div>}
      {info.intro && <p style={{ margin: 0, fontWeight: 600 }}>{info.intro}</p>}
      {welcome && from && <p className="muted" style={{ margin: 0 }}>You were moved from <strong>{from}</strong> to <strong>{role}</strong>. Here is what changes.</p>}
      <section className="role-sec"><h3>Your duties</h3><ul>{info.duties.map((d) => <li key={d}>{d}</li>)}</ul></section>
      <section className="role-sec"><h3>{info.powersTitle ?? "What you can do"}</h3><ul>{info.powers.map((d) => <li key={d}>{d}</li>)}</ul></section>
      {info.limits.length > 0 && <section className="role-sec"><h3>{info.limitsTitle ?? "Limits"}</h3><ul>{info.limits.map((d) => <li key={d}>{d}</li>)}</ul></section>}
      <div className="modal-actions"><button className="btn btn-green" onClick={onClose}>{welcome ? "Got it" : "Close"}</button></div>
    </Modal>
  )
}
