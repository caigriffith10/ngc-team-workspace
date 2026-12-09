"use client"

import { useId } from "react"
import { useModal } from "@/lib/useModal"
import Portal from "@/components/Portal"

/** A small dialog with Escape, focus trap and focus return (see lib/useModal.ts). */
export default function Modal({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: React.ReactNode }) {
  const ref = useModal<HTMLDivElement>(onClose, "dialog")
  const id = useId()
  return (
    <Portal><div className="modal-back" onClick={onClose}>
      <div className={`modal${wide ? " wide" : ""}`} ref={ref} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <h2 id={id}>{title}</h2>
        {children}
      </div>
    </div></Portal>
  )
}
