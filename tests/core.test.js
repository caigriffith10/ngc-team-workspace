// Run with: npm test
const test = require("node:test")
const assert = require("node:assert")
const { createHash } = require("node:crypto")
const { readDB, writeDB, putFile, getFile, deleteFile, _setQueryForTests } = require("../.test-build/db")
const { countAttempt, forgetAttempts } = require("../.test-build/throttle")
const { hoursFor, csvCell } = require("../.test-build/service")
const { applySignOuts, planImport } = require("../.test-build/signouts")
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

test("sheet hours and admin changes add up, and exported cells cannot run", () => {
  const svc = { ...emptyService(), entries: [{ id: "e", userId: "u", date: "2026-09-12", minutes: -60, note: "" }] }
  const days = [{ key: "u|2026-09-05", userId: "u", date: "2026-09-05", signIn: "09:00", signOut: "", minutes: 180 }]
  assert.strictEqual(hoursFor("u", days, svc).totalMin, 120)
  assert.strictEqual(csvCell("=1+1"), '"\'=1+1"')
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

test("older data keeps counting: two roles, approved requests kept", async () => {
  fakeDb({ accounts: [{ id: "u", role: "Senior Lead" }], service: { entries: [], requests: [{ id: "r1", userId: "u", date: "2026-03-01", minutes: 60, status: "approved", desc: "x" }] } })
  const db = await readDB("accounts", "service")
  assert.strictEqual(db.accounts[0].role, "Volunteer")
  assert.strictEqual(hoursFor("r", [], db.service).totalMin, 0)
  assert.deepStrictEqual(db.service.requests.map((r) => r.id), ["r1"])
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

test("saving keeps a retired role, so hidden content does not open to everyone", () => {
  const course = sanitizeCourse({ roles: [], pages: [] }, { roles: ["Officer"] }, ["Volunteer"])
  const guide = sanitizeGuide({ roles: ["Volunteer"] }, { roles: ["Senior Lead"], files: [] }, ["Volunteer"])
  assert.deepStrictEqual([course.roles, guide.roles], [["Officer"], ["Senior Lead", "Volunteer"]])
})

test("names that differ only in spacing or case are the same person", () => {
  assert.strictEqual(nameKey("Sam  Lee"), nameKey("sam-lee"))
  assert.notStrictEqual(nameKey("Zoë"), nameKey("Zo"))
})

test("hours in the spreadsheet become one check-in per day, and an unticked one stays unticked", () => {
  const checkins = [], people = [{ id: "u", name: "Sam Lee", role: "Volunteer" }]
  const run = (hours) => applySignOuts(checkins, people, [{ date: "2026-12-26", name: "sam  lee", hours, signOut: "" }, { date: "TEST", name: "sam lee", hours: 3, signOut: "" }])
  assert.deepStrictEqual([run(3), run(3), checkins.length, checkins[0].minutes], [true, false, 1, 180])
  assert.deepStrictEqual([run(1.5), checkins[0].minutes], [true, 90])
  checkins[0].removed = true
  assert.deepStrictEqual([run(3), checkins.length, checkins[0].minutes], [false, 1, 90])
})

test("a sealed password can be read back, and only the right one logs in", () => {
  process.env.AUTH_SECRET = "test-secret-for-this-run-only-0123456789"
  const { seal, readOldPassword, hashPassword, passwordMatches } = require("../.test-build/crypto")
  assert.strictEqual(readOldPassword(seal("demo-pass-1")), "demo-pass-1")
  assert.deepStrictEqual([passwordMatches("demo-pass-1", hashPassword("demo-pass-1")), passwordMatches("x", hashPassword("demo-pass-1"))], [true, false])
})

test("a missing-hours request counts only once approved, and a cutoff trims sheet hours", () => {
  const r = { id: "r", userId: "u", date: "2026-12-05", startTime: "09:00", endTime: "11:00", minutes: 120, desc: "setup", status: "pending", approvedMinutes: null }
  const svc = { entries: [], requests: [r], notes: {}, overrides: {}, cutoffTime: "" }
  const day = [{ key: "u|2026-12-12", userId: "u", date: "2026-12-12", signIn: "09:00", signOut: "12:30", minutes: 180 }]
  const total = () => hoursFor("u", day, svc).totalMin
  assert.strictEqual(total(), 180)
  r.status = "approved"; r.approvedMinutes = 90
  assert.strictEqual(total(), 270)
  svc.cutoffTime = "12:00"
  assert.strictEqual(total(), 240)
})

test("importing dates adds each once and only removes upcoming imported days", () => {
  const day = (date, fromSheet) => ({ id: date, date, fromSheet })
  const days = [day("2027-01-02", true), day("2027-01-09", true), day("2027-01-16", false), day("2027-01-23", true)]
  const plan = planImport(days, ["2027-01-23", "2027-01-30", "2027-01-30", "2027-01-02"], [], "2027-01-08")
  assert.deepStrictEqual(plan.add, ["2027-01-30"])
  assert.deepStrictEqual(plan.gone.map((d) => d.date), ["2027-01-09"])
  assert.deepStrictEqual(planImport(days, ["2027-01-30"], ["Row 2: 13/1"], "2027-01-08").gone, [])
  assert.deepStrictEqual(planImport(days, [], [], "2027-01-08").gone, [])
})

test("hours go to the account assigned that sheet name", () => {
  const checkins = []
  applySignOuts(checkins, [{ id: "a", name: "Samuel Lee", sheetName: "Sam Lee" }, { id: "b", name: "Sam Lee", sheetName: "Sammy" }], [{ date: "2027-01-09", name: "sam lee", hours: 2, signOut: "11:00" }])
  assert.deepStrictEqual(checkins.map((c) => c.userId), ["a"])
})

test("a list of names becomes logins: usernames numbered when shared, admins only by the root, nobody doubled", () => {
  process.env.AUTH_SECRET = "test-secret-for-this-run-only-0123456789"
  const { addFromList } = require("../.test-build/bulk")
  const accounts = [{ id: "c", name: "Robin Vale", username: "rvale", role: "Volunteer", password: hashPassword("old-password") }]
  assert.ok(addFromList(accounts, "Ada Stone, admin", false).error)
  assert.ok(addFromList(accounts, "Reed, Dana", true).error)
  const out = addFromList(accounts, "Robin Vale, admin\nDana Reed\nDrew  Reed\nMax Q. Stone\ndrew reed\n", true)
  assert.deepStrictEqual(out.logins.map((l) => l.username), ["rvale", "dreed", "dreed2", "mstone"])
  assert.strictEqual(out.made, 3)
  assert.deepStrictEqual(accounts.map((a) => [a.role, !!a.secret]), [["Admin", false], ["Volunteer", true], ["Volunteer", true], ["Volunteer", true]])
  for (const l of out.logins) assert.ok(l.password.length === 12 && passwordMatches(l.password, accounts.find((a) => a.username === l.username).password))
  const again = addFromList(accounts, "Dana Reed\nRobin Vale, admin", true)
  assert.deepStrictEqual([again.made, again.logins[0].password, again.logins[1].password], [0, out.logins[1].password, "(unchanged)"])
})
