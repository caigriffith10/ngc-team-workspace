// Three-way merge, so two saves at the same moment don't erase each other:
// what I changed (base -> mine) is applied on top of what is stored now (theirs). Same field changed by both: mine wins.

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v)
const SETS = new Set(["assignedTo", "roles", "attChecked"]) // plain lists where both people's additions should be kept

function idOf(x: unknown): string {
  if (!isObj(x)) return JSON.stringify(x)
  if (x.id !== undefined) return String(x.id)
  if (x.userId !== undefined) return `${x.userId}|${x.courseId ?? x.date}`
  return JSON.stringify(x)
}

export function merge(base: unknown, mine: unknown, theirs: unknown, prop = ""): unknown {
  if (same(mine, base)) return theirs
  if (prop === "count" && typeof mine === "number" && typeof theirs === "number") return theirs + mine - (typeof base === "number" ? base : 0)
  if (same(theirs, base)) return mine
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    if (!SETS.has(prop) && !mine.every(isObj)) return mine
    const index = (list: unknown) => new Map((Array.isArray(list) ? list : []).map((x) => [idOf(x), x]))
    const b = index(base), m = index(mine), t = index(theirs)
    const kept = theirs
      .filter((x) => !(b.has(idOf(x)) && !m.has(idOf(x)))) // I removed it
      .map((x) => (m.has(idOf(x)) ? merge(b.get(idOf(x)), m.get(idOf(x)), x) : x))
    return [...kept, ...mine.filter((x) => !b.has(idOf(x)) && !t.has(idOf(x)))] // what I added
  }
  if (isObj(mine) && isObj(theirs)) {
    const b = isObj(base) ? base : {}
    const out: Record<string, unknown> = {}
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      if (!(k in mine)) { if (!(k in b)) out[k] = theirs[k] } // in b but not mine: I removed it
      else if (!(k in theirs)) { if (!(k in b)) out[k] = mine[k] } // in b but not theirs: they removed it
      else out[k] = merge(b[k], mine[k], theirs[k], k)
    }
    return out
  }
  return mine
}
