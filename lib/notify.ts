import { Notice, uid } from "./types"

const KEEP = 80 // per person; the oldest go first

/** Adds a line to someone's notifications. Keep the wording neutral: never say who made the change. */
export function notify(list: Notice[], userId: string, text: string) {
  list.push({ id: uid(), userId, at: new Date().toISOString(), text: text.slice(0, 400), read: false })
  const mine = list.filter((n) => n.userId === userId)
  if (mine.length > KEEP) {
    const drop = new Set(mine.slice(0, mine.length - KEEP).map((n) => n.id))
    for (let i = list.length - 1; i >= 0; i--) if (drop.has(list[i].id)) list.splice(i, 1)
  }
}
