// Run with: npm test
const test = require("node:test")
const assert = require("node:assert")
const { createHash } = require("node:crypto")
const { readDB, writeDB, putFile, getFile, deleteFile, _setQueryForTests } = require("../.test-build/db")
const { countAttempt, forgetAttempts } = require("../.test-build/throttle")
const { hoursFor, totalMinutes, csvCell } = require("../.test-build/service")
const { applySignOuts } = require("../.test-build/signouts")
const { complianceStatus } = require("../.test-build/compliance")
const { passwordMatches, hashPassword, isOldPassword } = require("../.test-build/crypto")
const { emptyService } = require("../.test-build/types")
const { cleanSearch } = require("../.test-build/sanitize")
const { sanitizeCourse, sanitizeGuide } = require("../.test-build/validate")
const { nameKey } = require("../.test-build/username")

// A pretend Postgres that answers just the statements lib/db.ts sends.
function fakeDb(data) {
  const kv = new Map(Object.entries(data).map(([k, v]) => [k, JSON.stringify(v)]))
  const md5 = (s) => createHash("md5").update(s).digest("hex")
  _setQueryForTests(async (sql, p = []) => {
    if (sql.startsWith("create")) return []
    if (sql.startsWith("select 1")) return [1]
    if (sql.startsWith("select key")) return JSON.parse(p[0]).filter((k) => kv.has(k)).map((key) => ({ key, value: JSON.parse(kv.get(key)) }))
    const old = kv.get(p[0])
    if (sql.startsWith("select value from")) return old === undefined ? [] : [{ value: JSON.parse(old) }]
    if (sql.startsWith("delete")) { kv.delete(p[0]); return [] }
    if (sql.startsWith("select value")) return old === undefined ? [] : [{ value: JSON.parse(old), hash: md5(old) }]
    if (sql.startsWith("update")) { if (md5(old) !== p[2]) return []; kv.set(p[0], p[1]); return [1] }
    if (sql.startsWith("insert")) { if (old !== undefined) return []; kv.set(p[0], p[1]); return [1] }
    throw new Error("unexpected query " + sql)
  })
}

test("two saves at once keep both changes", async () => {
  fakeDb({ completions: [{ id: "old", passed: true }], service: emptyService() })
  const a = await readDB("completions", "service"), b = await readDB("completions", "service")
  a.completions.push({ id: "a", files: [], responses: {} }); a.service.checkins.push({ id: "a" })
  b.completions.push({ id: "b", files: [], responses: {} }); b.service.checkins.push({ id: "b" })
  await Promise.all([writeDB(a), writeDB(b)])
  const now = await readDB("completions", "service")
  assert.deepStrictEqual(now.completions.map((c) => c.id).sort(), ["a", "b", "old"])
  assert.deepStrictEqual(now.service.checkins.map((c) => c.id).sort(), ["a", "b"])
})

test("a removed record stays removed", async () => {
  fakeDb({ redos: [{ userId: "u", courseId: "c" }] })
  const a = await readDB("redos"), b = await readDB("redos")
  a.redos = []; await writeDB(a)
  b.redos.push({ userId: "v", courseId: "c" }); await writeDB(b)
  assert.deepStrictEqual((await readDB("redos")).redos.map((r) => r.userId), ["v"])
})

test("guesses sent at the same moment cannot pass the limit", async () => {
  fakeDb({ throttle: {} })
  const rules = [{ key: "user:x", max: 3, windowMs: 60_000 }]
  const tries = await Promise.all(Array.from({ length: 10 }, async () => countAttempt(await readDB("throttle"), rules)))
  assert.strictEqual(tries.filter(Boolean).length, 3)
  await forgetAttempts(await readDB("throttle"), rules)
  assert.strictEqual(await countAttempt(await readDB("throttle"), rules), true)
})

test("a check-in is 3 hours, adjustments add up, a cancelled class counts for nothing", () => {
  const svc = { ...emptyService(), checkins: [{ id: "u|1", userId: "u", date: "2026-09-05", minutes: 180 }, { id: "u|2", userId: "u", date: "2026-09-12", minutes: 180 }], entries: [{ id: "e", userId: "u", date: "2026-09-12", minutes: -60, note: "" }] }
  assert.strictEqual(totalMinutes(hoursFor("u", svc, [{ date: "2026-09-12", cancelled: true }])), 120)
  assert.strictEqual(csvCell("=1+1"), '"\'=1+1"')
})

test("compliance lasts one year and needs verifying", () => {
  const at = (completed, verified) => complianceStatus({ completed, verified }, "2026-12-23")
  assert.deepStrictEqual([at("", false), at("2025-12-23", true), at("2026-01-10", true), at("2026-06-01", false), at("2026-06-01", true)], ["missing", "expired", "expiring", "unverified", "verified"])
})

test("passwords are one-way, and old readable ones still sign in", () => {
  const h = hashPassword("correct horse")
  assert.ok(!h.includes("correct") && passwordMatches("correct horse", h) && !passwordMatches("wrong", h))
  process.env.AUTH_SECRET = "0123456789abcdef0123"
  const c = require("node:crypto"), iv = c.randomBytes(12), e = c.createCipheriv("aes-256-gcm", c.scryptSync(process.env.AUTH_SECRET, "ngc-workspace-passwords", 32), iv)
  const enc = Buffer.concat([e.update("old pass"), e.final()])
  const old = [iv, e.getAuthTag(), enc].map((b) => b.toString("base64")).join(":")
  assert.ok(isOldPassword(old) && passwordMatches("old pass", old) && !passwordMatches("old pasz", old))
})

test("older data keeps counting: two roles, approved hours carried over", async () => {
  fakeDb({ accounts: [{ id: "u", role: "Senior Lead" }], service: { entries: [], requests: [{ id: "r1", userId: "u", date: "2026-03-01", minutes: 60, status: "approved", desc: "x" }] } })
  const db = await readDB("accounts", "service")
  assert.strictEqual(db.accounts[0].role, "Volunteer")
  assert.deepStrictEqual(db.service.entries.map((e) => [e.id, e.minutes]), [["r1", 60]])
  assert.deepStrictEqual(db.service.checkins, [])
})

test("a search box cannot hold a script tag", () => {
  assert.strictEqual(cleanSearch("<script>alert(1)</script>"), "scriptalert(1)/script")
  assert.strictEqual(cleanSearch("Mary-Jane O'Neil"), "Mary-Jane O'Neil")
})

test("an uploaded file is stored on its own and can be removed", async () => {
  fakeDb({})
  const ref = await putFile({ data: "data:text/plain;base64,aGk=", owner: "u", shared: false })
  assert.strictEqual((await getFile(ref)).owner, "u")
  assert.strictEqual(await getFile("accounts"), null) // only file references can be read this way
  await deleteFile(ref)
  assert.strictEqual(await getFile(ref), null)
})

test("an early sign-out cuts the 3 hours to the time after 9 AM", () => {
  const checkins = [{ id: "u|d", userId: "u", date: "2026-12-23", minutes: 180 }]
  const run = (signOut) => { applySignOuts(checkins, [{ id: "u", name: "Sam Lee" }], [{ date: "2026-12-23", name: "sam  lee", signOut }]); return checkins[0].minutes }
  assert.deepStrictEqual([run("10:30"), run("12:45"), run("08:50")], [90, 180, 0])
})

test("saving keeps a retired role, so hidden content does not open to everyone", () => {
  const course = sanitizeCourse({ roles: [], pages: [] }, { roles: ["Officer"] }, ["Volunteer"])
  const guide = sanitizeGuide({ roles: ["Volunteer"] }, { roles: ["Senior Lead"], files: [] }, ["Volunteer"])
  assert.deepStrictEqual([course.roles, guide.roles], [["Officer"], ["Senior Lead", "Volunteer"]])
})

test("names that differ only in spacing or case are the same person", () => {
  assert.strictEqual(nameKey("Sam  Lee"), nameKey("sam-lee"))
  assert.notStrictEqual(nameKey("Zoë"), nameKey("Zo"))
})
