import type { Account } from "./types"

/** Who a choice of "everyone / some roles / some people" means. Admins are never included. */
export function pickTargets(target: unknown, accounts: Pick<Account, "id" | "role">[]): string[] {
  const t = (target ?? {}) as { mode?: string; roles?: unknown; people?: unknown }
  const pool = accounts.filter((a) => a.role !== "Admin")
  if (t.mode === "everyone") return pool.map((a) => a.id)
  if (t.mode === "roles" && Array.isArray(t.roles)) return pool.filter((a) => (t.roles as unknown[]).includes(a.role)).map((a) => a.id)
  if (t.mode === "people" && Array.isArray(t.people)) return pool.filter((a) => (t.people as unknown[]).includes(a.id)).map((a) => a.id)
  return []
}
