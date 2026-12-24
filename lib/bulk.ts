import { hashPassword, readOldPassword, seal } from "./crypto"
import { Account, Role, uid } from "./types"
import { nameKey, randomPassword, usernameFor, usernameKey } from "./username"

export type Login = { name: string; username: string; password: string }

/**
 * A login for every name in the list: one per line, with ", admin" after a name to make them an admin.
 * People who already have one keep it. Changes `accounts` and returns what to hand out.
 */
export function addFromList(accounts: Account[], list: string, byRoot: boolean): { logins: Login[]; made: number } | { error: string } {
  const lines = list.split("\n").map((l) => l.trim()).filter(Boolean)
  if (!lines.length) return { error: "Type at least one name." }
  if (lines.length > 200) return { error: "200 names at most at a time." }
  const taken = new Set(accounts.map((a) => usernameKey(a.username)))
  const logins = new Map<string, Login>()
  let made = 0
  for (const line of lines) {
    const at = line.lastIndexOf(",") // the last one only: a name can hold commas ("Dana Lee, Jr.")
    const [raw, mark] = at < 0 ? [line, ""] : [line.slice(0, at), line.slice(at + 1)]
    const name = raw.trim().replace(/\s+/g, " ").slice(0, 100)
    const word = mark.trim().toLowerCase()
    if (!nameKey(name) || (word && word !== "admin")) return { error: `Write "First Last" or "First Last, admin". This line isn't either: ${line.slice(0, 60)}` }
    const role: Role = word ? "Admin" : "Volunteer"
    if (role === "Admin" && !byRoot) return { error: "Only the root account decides who is an admin." }
    let acct = accounts.find((a) => nameKey(a.sheetName || a.name) === nameKey(name) || nameKey(a.name) === nameKey(name))
    let password = ""
    if (!acct) {
      password = randomPassword()
      acct = { id: uid(), name, username: usernameFor(name, taken), email: "", role, password: hashPassword(password), createdAt: new Date().toISOString() }
      if (role === "Volunteer") acct.secret = seal(password)
      accounts.push(acct)
      made++
    } else if (role === "Admin" && acct.role !== "Admin") {
      // Admins could read the old volunteer password, so a new admin needs a fresh one.
      password = randomPassword()
      Object.assign(acct, { role, password: hashPassword(password), sv: (acct.sv ?? 0) + 1 })
      delete acct.secret
    }
    if (!logins.has(acct.id) || password) logins.set(acct.id, { name: acct.name, username: acct.username, password: password || (acct.secret ? readOldPassword(acct.secret) : "") || "(unchanged)" })
  }
  return { logins: [...logins.values()], made }
}
