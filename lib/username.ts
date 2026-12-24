// Usernames can have spaces and capital letters, and are matched without caring about case or extra spaces.
// Passwords are NOT touched by any of this: they stay exactly case-sensitive.

/** What the person typed, tidied: trimmed, and runs of spaces squeezed to one. Capitals are kept for display. */
export const cleanUsername = (s: string) => s.trim().replace(/\s+/g, " ")

/** The form used for comparing: "Mr  Smith" and "mr smith" are the same username. */
export const usernameKey = (s: string) => cleanUsername(s).toLowerCase()

export const USERNAME_RULE = "Username: 3-30 characters, letters, numbers, spaces, . _ - only."
export const isValidUsername = (s: string) => /^[A-Za-z0-9._ -]{3,30}$/.test(s)

/** Names that differ only in case, spaces or punctuation count as the same person (sign-outs are matched by name). */
export const nameKey = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")

/** Who the Manage Admins list shows: every account but root, plus names on the sign-in sheet that have no login yet. */
export function adminChoices(accounts: { id: string; name: string; sheetName?: string; role: string; root?: boolean }[], sheetNames: string[]) {
  const have = new Set(accounts.flatMap((a) => [nameKey(a.name), nameKey(a.sheetName || a.name)]))
  const out: { id?: string; name: string; admin: boolean; login: boolean }[] = accounts.filter((a) => !a.root).map((a) => ({ id: a.id, name: a.name, admin: a.role === "Admin", login: true })) // root is its own role
  for (const name of sheetNames) {
    const k = nameKey(name)
    if (k && !have.has(k)) { have.add(k); out.push({ name, admin: false, login: false }) }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

/** What saving Manage Admins changes: names to make admins, and account ids to take admin away from. */
export function adminChanges(choices: { id?: string; name: string; admin: boolean }[], ticked: string[]) {
  return {
    add: choices.filter((c) => !c.admin && ticked.includes(c.name)).map((c) => c.name),
    remove: choices.flatMap((c) => (c.admin && c.id && !ticked.includes(c.name) ? [c.id] : [])),
  }
}

/** A readable random password (no look-alike letters). */
export function randomPassword(): string {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => chars[b % chars.length]).join("")
}

/** First letter of the first name + the last name, lowercase; numbered when taken. Adds it to `taken`. */
export function usernameFor(name: string, taken: Set<string>): string {
  const words = name.normalize("NFD").replace(/[^a-z0-9 ]/gi, "").toLowerCase().split(" ").filter(Boolean)
  const base = (words.length > 1 ? words[0][0] + words[words.length - 1] : words[0] ?? "user").slice(0, 27)
  let out = base
  for (let n = 2; out.length < 3 || taken.has(out); n++) out = base + n
  taken.add(out)
  return out
}
