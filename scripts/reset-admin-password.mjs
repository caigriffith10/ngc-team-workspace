// Forgot the root (first admin) password? Usage: node scripts/reset-admin-password.mjs "new password"
// Works on the local data file, or on the hosted database when DATABASE_URL is set.
import { randomBytes, scryptSync } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"

const pw = process.argv[2]
if (!pw || pw.length < 10) { console.error('Usage: node scripts/reset-admin-password.mjs "new password"   (at least 10 characters)'); process.exit(1) }
const salt = randomBytes(16)
const hash = `scrypt:${salt.toString("base64")}:${scryptSync(pw, salt, 32).toString("base64")}`
const reset = (accounts) => {
  const admin = accounts.find((a) => a.root) ?? accounts.find((a) => a.role === "Admin")
  if (!admin) throw new Error("No admin account found.")
  admin.password = hash
  admin.sv = (admin.sv ?? 0) + 1
  return admin.username
}

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL
if (url) {
  const { neon } = await import("@neondatabase/serverless")
  const sql = neon(url)
  const [row] = await sql.query("select value from kv where key = 'accounts'")
  const name = reset(row.value)
  await sql.query("update kv set value = $1::jsonb where key = 'accounts'", [JSON.stringify(row.value)])
  console.log(`Password changed for ${name}.`)
} else {
  const db = JSON.parse(readFileSync("data/db.json", "utf8"))
  const name = reset(db.accounts)
  writeFileSync("data/db.json", JSON.stringify(db, null, 2))
  console.log(`Password changed for ${name}.`)
}
