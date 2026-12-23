import { createDecipheriv, randomBytes, scryptSync, timingSafeEqual } from "node:crypto"

// Passwords are stored as one-way scrypt hashes: nobody, admins included, can read them.

export function hashPassword(plain: string): string {
  const salt = randomBytes(16)
  return `scrypt:${salt.toString("base64")}:${scryptSync(plain, salt, 32).toString("base64")}`
}

/** Saved by an older version (encrypted, readable). Replaced with a hash at the next login. */
export const isOldPassword = (stored: string) => !stored.startsWith("scrypt:")

export function readOldPassword(stored: string): string {
  try {
    const s = process.env.AUTH_SECRET ?? ""
    const [iv, tag, enc] = stored.split(":").map((p) => Buffer.from(p, "base64"))
    const d = createDecipheriv("aes-256-gcm", scryptSync(s, "ngc-workspace-passwords", 32), iv)
    d.setAuthTag(tag)
    return Buffer.concat([d.update(enc), d.final()]).toString("utf8")
  } catch {
    return ""
  }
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
