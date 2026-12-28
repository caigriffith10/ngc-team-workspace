import { createCipheriv, createDecipheriv, randomBytes, scryptSync, timingSafeEqual } from "node:crypto"

// Logins are checked against one-way scrypt hashes. Volunteers also get an encrypted copy (seal) that admins can read.
const key = () => scryptSync(process.env.AUTH_SECRET ?? "", "ngc-workspace-passwords", 32)

export function seal(plain: string): string {
  const iv = randomBytes(12)
  const c = createCipheriv("aes-256-gcm", key(), iv)
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()])
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64")).join(":")
}

export function hashPassword(plain: string): string {
  const salt = randomBytes(16)
  return `scrypt:${salt.toString("base64")}:${scryptSync(plain, salt, 32).toString("base64")}`
}

/** A password field saved by an older version (same encryption as seal). Replaced with a hash at the next login. */
export const isOldPassword = (stored: string) => !stored.startsWith("scrypt:")

export function readOldPassword(stored: string): string {
  try {
    const [iv, tag, enc] = stored.split(":").map((p) => Buffer.from(p, "base64"))
    const d = createDecipheriv("aes-256-gcm", key(), iv)
    d.setAuthTag(tag)
    return Buffer.concat([d.update(enc), d.final()]).toString("utf8")
  } catch {
    return ""
  }
}

/** The owner's way back in: while ADMIN_RESET_PASSWORD is set, "admin" plus that password becomes the main admin's login password. */
export function ownerReset<A extends { role: string; root?: boolean; password: string; sv?: number }>(accounts: A[], username: string, typed: string, reset = process.env.ADMIN_RESET_PASSWORD): A | undefined {
  const want = reset?.trim()
  if (!want || username !== "admin" || !passwordMatches(typed, hashPassword(want))) return
  const admin = accounts.find((a) => a.root) ?? accounts.find((a) => a.role === "Admin")
  if (admin && !passwordMatches(typed, admin.password)) { admin.password = hashPassword(typed); admin.sv = (admin.sv ?? 0) + 1 }
  return admin
}

export function passwordMatches(typed: string, stored: string): boolean {
  if (isOldPassword(stored)) {
    const plain = Buffer.from(readOldPassword(stored))
    const given = Buffer.from(typed)
    return plain.length > 0 && plain.length === given.length && timingSafeEqual(plain, given)
  }
  const [, salt, hash] = stored.split(":")
  const want = Buffer.from(hash ?? "", "base64")
  return want.length === 32 && timingSafeEqual(scryptSync(typed, Buffer.from(salt, "base64"), 32), want)
}
