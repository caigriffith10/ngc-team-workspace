import { Notice, uid } from "./types"

/**
 * Keeps the admin's "spreadsheet problem" notification in step with reality, and never stacks them:
 *  - spreadsheet fine (issue = "")      -> any old problem notice is removed
 *  - broken, same problem already shown -> nothing changes
 *  - broken, nothing shown or a different problem -> exactly one notice (the old one is replaced)
 * Returns true if the list changed.
 */
export function syncSheetNotice(list: Notice[], userId: string, issue: string): boolean {
  const mine = list.filter((n) => n.userId === userId && n.kind === "sheet")
  const text = issue ? `Spreadsheet problem. ${issue}` : ""
  if (!issue) { for (const n of mine) list.splice(list.indexOf(n), 1); return mine.length > 0 }
  if (mine.length === 1 && mine[0].text === text) return false
  for (const n of mine) list.splice(list.indexOf(n), 1)
  list.push({ id: uid(), userId, at: new Date().toISOString(), text: text.slice(0, 400), read: false, kind: "sheet" })
  return true
}

const KEEP = 80 // per person; the oldest go first

/** Adds a line to someone's notifications. Keep the wording neutral: never say who made the change. */
export function notify(list: Notice[], userId: string, text: string, kind: "update" | "message" = "update") {
  list.push({ id: uid(), userId, at: new Date().toISOString(), text: text.slice(0, kind === "message" ? 500 : 400), read: false, kind })
  const mine = list.filter((n) => n.userId === userId)
  if (mine.length > KEEP) {
    const drop = new Set(mine.slice(0, mine.length - KEEP).map((n) => n.id))
    for (let i = list.length - 1; i >= 0; i--) if (drop.has(list[i].id)) list.splice(i, 1)
  }
}
