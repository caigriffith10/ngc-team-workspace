"use client"

import { useEffect } from "react"
import { applyTheme } from "@/lib/theme"

/**
 * Applies the signed-in person's saved choice (and remembers it on this device for the login page).
 * No saved choice = match the device, following it live when the phone switches light/dark.
 */
export default function ThemeSync({ theme }: { theme?: "light" | "dark" }) {
  useEffect(() => {
    applyTheme(theme ?? "system")
  }, [theme])
  return null
}
