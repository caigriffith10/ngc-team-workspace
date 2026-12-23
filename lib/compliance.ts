// Shared by the browser and the server. Annual requirements for volunteers.
import type { ComplianceItem } from "./types"

export const REQUIREMENTS = [
  { id: "background", label: "Background check" },
  { id: "minors", label: "Protecting Minors training" },
] as const
export type RequirementId = (typeof REQUIREMENTS)[number]["id"]

export type ComplianceStatus = "missing" | "expired" | "unverified" | "expiring" | "verified"
export const STATUS_TEXT: Record<ComplianceStatus, { label: string; tone: string }> = {
  missing: { label: "Not done", tone: "red" },
  expired: { label: "Expired", tone: "red" },
  unverified: { label: "Waiting for verification", tone: "amber" },
  expiring: { label: "Expires soon", tone: "orange" },
  verified: { label: "Verified", tone: "green" },
}

/** One year after completion. */
export const expiresOn = (completed: string) => `${Number(completed.slice(0, 4)) + 1}${completed.slice(4)}`

export function complianceStatus(item: ComplianceItem | undefined, today: string): ComplianceStatus {
  if (!item?.completed) return "missing"
  const end = expiresOn(item.completed)
  if (end <= today) return "expired"
  if (!item.verified) return "unverified"
  const soon = new Date(Date.parse(today + "T00:00:00Z") + 30 * 86_400_000).toISOString().slice(0, 10)
  return end <= soon ? "expiring" : "verified"
}
