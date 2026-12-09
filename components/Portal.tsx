"use client"

import { createPortal } from "react-dom"

/**
 * Renders its children straight into <body>. Pop-ups use it so they are always centered on the screen:
 * a pop-up left inside a section that is mid fade-in/lift animation gets positioned relative to that section instead of the window.
 */
export default function Portal({ children }: { children: React.ReactNode }) {
  if (typeof document === "undefined") return null
  return createPortal(children, document.body)
}
