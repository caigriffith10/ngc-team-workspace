// Run with: npm test
const test = require("node:test")
const assert = require("node:assert")
const { createHash } = require("node:crypto")
const { readDB, writeDB, putFile, getFile, _setQueryForTests } = require("../.test-build/db")
const { countAttempt, forgetAttempts } = require("../.test-build/throttle")
const { fallAndSpring, minutesIn, hoursFor, csvCell, toSessions, calcSession, clearReviewed, accountDenial } = require("../.test-build/service")
const { applySignOuts, planImport, renameAccount } = require("../.test-build/signouts")
const { passwordMatches, hashPassword, isOldPassword } = require("../.test-build/crypto")
const { emptyService } = require("../.test-build/types")
const { cleanSearch } = require("../.test-build/sanitize")
const { sanitizeCourse, sanitizeGuide, scheduleChanged } = require("../.test-build/validate")
const { nameKey } = require("../.test-build/username")

// A pretend Postgres that answers just the statements lib/db.ts sends.
function fakeDb(data) {
  const kv = new Map(Object.entries(data).map(([k, v]) => [k, JSON.stringify(v)]))
  const md5 = (s) => createHash("md5").update(s).digest("hex")
  const sent = []
  _setQueryForTests(async (sql, p = []) => {
    sent.push(sql)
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
  return sent
}

test("reading accounts costs one database trip once the database exists", async () => {
  const sent = fakeDb({ accounts: [{ id: "a", role: "Admin", root: true }] })
  await readDB("accounts")
  assert.strictEqual(sent.filter((s) => s.startsWith("select")).length, 1)
})

test("a hosted database never starts with a guessable admin password", async () => {
  const before = { ...process.env }
  process.env.DATABASE_URL = "postgres://test"
  process.env.ADMIN_INITIAL_PASSWORD = "NextGenCoders-2027" // long enough, but built from the club's name
  _setQueryForTests(async () => []) // a brand-new, empty database
  await assert.rejects(readDB("accounts"), /ADMIN_INITIAL_PASSWORD/)
  process.env = before
})

test("a password has no minimum length, but can't be empty", async () => {
  const before = { ...process.env }
  process.env.DATABASE_URL = "postgres://test"
  process.env.ADMIN_INITIAL_PASSWORD = "q7"
  _setQueryForTests(async () => [])
  await assert.doesNotReject(readDB("accounts"))
  process.env = before
  // The reset script, run on a throwaway data file.
  const fs = require("node:fs"), path = require("node:path")
  const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "ngc-"))
  const file = path.join(dir, "data", "db.json")
  fs.mkdirSync(path.dirname(file))
  fs.writeFileSync(file, JSON.stringify({ accounts: [{ username: "root", role: "Admin", root: true }] }))
  const run = (pw) => require("node:child_process").spawnSync(process.execPath, [path.join(__dirname, "..", "scripts", "reset-admin-password.mjs"), pw], { cwd: dir, env: { ...process.env, DATABASE_URL: "", POSTGRES_URL: "" } }).status
  assert.strictEqual(run(""), 1)
  assert.strictEqual(run("q7"), 0)
  assert.ok(passwordMatches("q7", JSON.parse(fs.readFileSync(file, "utf8")).accounts[0].password))
  fs.rmSync(dir, { recursive: true, force: true })
})

test("the owner's reset password opens the main admin account, only while it is set", () => {
  const { ownerReset } = require("../.test-build/crypto")
  const accounts = [{ username: "boss", role: "Admin", root: true, password: hashPassword("old-pw") }]
  assert.strictEqual(ownerReset(accounts, "admin", "q7", ""), undefined) // not set
  assert.strictEqual(ownerReset(accounts, "admin", "wrong", "q7"), undefined)
  assert.strictEqual(ownerReset(accounts, "volunteer", "q7", "q7"), undefined)
  assert.ok(passwordMatches("old-pw", accounts[0].password)) // nothing changed yet
  assert.strictEqual(ownerReset(accounts, "admin", "q7", "q7 "), accounts[0])
  assert.ok(passwordMatches("q7", accounts[0].password))
  ownerReset(accounts, "admin", "q7", "q7")
  assert.strictEqual(accounts[0].sv, 1) // signing in again doesn't sign other devices out
})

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
  assert.strictEqual(hoursFor("u", [], db.service).totalMin, 60)
  assert.deepStrictEqual(db.service.requests.map((r) => r.id), ["r1"])
  assert.deepStrictEqual(db.service.checkins, [])
})

test("a search box cannot hold a script tag", () => {
  assert.strictEqual(cleanSearch("<script>alert(1)</script>"), "scriptalert(1)/script")
  assert.strictEqual(cleanSearch("Mary-Jane O'Neil"), "Mary-Jane O'Neil")
})

test("cleaned text cannot run code, and long guides and Word pastes survive", () => {
  const { sanitizeHtml } = require("../.test-build/sanitize")
  assert.strictEqual(sanitizeHtml('<p onclick="x()">Hi<script>alert(1)</script><img src=x onerror=alert(1)> <a href="javascript:alert(1)">go</a></p>'), "<p>Hi <a>go</a></p>")
  assert.ok(sanitizeHtml("<p>" + "word ".repeat(20000) + "END</p>").endsWith("END</p>"))
  assert.strictEqual(sanitizeHtml("<head><style>" + "p{margin:0}".repeat(20000) + "</style></head><p>Hello</p>"), "<p>Hello</p>")
  assert.strictEqual(sanitizeHtml("<!-- <style> --><p>Kept</p>"), "<p>Kept</p>") // a tag named in a comment cuts nothing
})

test("a new person cannot rename themself to someone else's name on the sheet", () => {
  const { claimsSheetName } = require("../.test-build/signouts")
  const roster = ["Jordan Lee", "Sam Smith"]
  assert.deepStrictEqual([claimsSheetName("New Person", "jordan  lee", roster), claimsSheetName("sam smith", "Jordan Lee", roster), claimsSheetName("Sam Smth", "Sam Smyth", roster)], [true, false, false])
})

test("an uploaded file is stored on its own", async () => {
  fakeDb({})
  const ref = await putFile({ data: "data:text/plain;base64,aGk=", owner: "u", shared: false })
  assert.strictEqual((await getFile(ref)).owner, "u")
  assert.strictEqual(await getFile("accounts"), null) // only file references can be read this way
})

test("a retired role stays while its box is ticked, and goes when unticked", () => {
  const save = (roles) => [sanitizeCourse({ roles, pages: [] }, { roles: ["Officer"] }, ["Volunteer"]).roles, sanitizeGuide({ roles }, { roles: ["Officer"], files: [] }, ["Volunteer"]).roles]
  assert.deepStrictEqual(save(["Officer", "Volunteer", "Made Up"]), [["Officer", "Volunteer"], ["Officer", "Volunteer"]])
  assert.deepStrictEqual(save([]), [[], []])
})

test("a schedule opened before someone else's change counts as out of date", () => {
  const day = (id, date, cancelled = false) => ({ id, date, title: "", startTime: "09:00", endTime: "12:00", location: "", notes: "", cancelled })
  const stored = [day("a", "2027-01-09"), day("b", "2027-01-16")]
  assert.strictEqual(scheduleChanged([day("b", "2027-01-16"), day("x", "2027-01-09")], stored), false)
  assert.strictEqual(scheduleChanged([day("a", "2027-01-09")], stored), true)
  assert.strictEqual(scheduleChanged([day("a", "2027-01-09", true), day("b", "2027-01-16")], stored), true)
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
  svc.cutoffTime = "11:00"
  assert.strictEqual(total(), 210)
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

test("sheet hours follow the username on the App Users tab before the name", () => {
  const people = [{ id: "a", name: "Samuel Lee", username: "slee" }, { id: "b", name: "Sam Lee", username: "samlee" }]
  const checkins = []
  const run = (username) => { applySignOuts(checkins, people, [{ date: "2027-01-09", name: "Sam Lee", username, hours: 3, signOut: "" }]); return checkins.map((c) => c.userId) }
  assert.deepStrictEqual(run("SLee"), ["a"])
  assert.deepStrictEqual(run("samlee"), ["b"]) // a wrong username gets fixed on the sheet: the hours move, nobody keeps a copy
  assert.deepStrictEqual(run("gone"), ["b"]) // a username nobody has falls back to the name
})

test("Manage Admins lists every account but root and sheet names without a login, and works out who to add and remove", () => {
  const { adminChoices, adminChanges } = require("../.test-build/username")
  const accounts = [{ id: "r", name: "Robin Vale", role: "Volunteer", sheetName: "Rob Vale" }, { id: "a", name: "Ada Stone", role: "Admin" }, { id: "x", name: "root", role: "Admin", root: true }]
  const choices = adminChoices(accounts, ["rob  vale", "ADA STONE", "Root", "Dana Reed", "dana reed", " "])
  assert.deepStrictEqual(choices, [
    { id: "a", name: "Ada Stone", admin: true, login: true },
    { name: "Dana Reed", admin: false, login: false },
    { id: "r", name: "Robin Vale", admin: false, login: true },
  ])
  assert.deepStrictEqual(adminChanges(choices, ["Ada Stone"]), { add: [], remove: [] })
  assert.deepStrictEqual(adminChanges(choices, ["Dana Reed", "Robin Vale"]), { add: ["Dana Reed", "Robin Vale"], remove: ["a"] })
})

test("a list of names becomes logins: usernames numbered when shared, admins only by the root, nobody doubled", () => {
  process.env.AUTH_SECRET = "test-secret-for-this-run-only-0123456789"
  const { addFromList } = require("../.test-build/bulk")
  const accounts = [{ id: "c", name: "Robin Vale", username: "rvale", role: "Volunteer", password: hashPassword("old-password") }]
  assert.ok(addFromList(accounts, "Ada Stone, admin", false).error)
  assert.ok(addFromList(accounts, "Reed, Dana", true).error)
  assert.strictEqual(addFromList([], "Dana Lee, Jr., admin", true).logins?.[0].name, "Dana Lee, Jr.")
  const out = addFromList(accounts, "Robin Vale, admin\nDana Reed\nDrew  Reed\nMax Q. Stone\ndrew reed\n", true)
  assert.deepStrictEqual(out.logins.map((l) => l.username), ["rvale", "dreed", "dreed2", "mstone"])
  assert.strictEqual(out.made, 3)
  assert.deepStrictEqual(accounts.map((a) => [a.role, !!a.secret]), [["Admin", false], ["Volunteer", true], ["Volunteer", true], ["Volunteer", true]])
  for (const l of out.logins) assert.ok(l.password.length === 12 && passwordMatches(l.password, accounts.find((a) => a.username === l.username).password))
  const again = addFromList(accounts, "Dana Reed\nRobin Vale, admin", true)
  assert.deepStrictEqual([again.made, again.logins[0].password, again.logins[1].password], [0, out.logins[1].password, "(unchanged)"])
})

test("a cancelled class gives no hours, unless another class ran that day", () => {
  const checkins = ["2027-01-09", "2027-01-16"].map((date) => ({ id: `u|${date}`, userId: "u", date, minutes: 180 }))
  const days = [{ date: "2027-01-09", cancelled: true }, { date: "2027-01-16", cancelled: true }, { date: "2027-01-16" }]
  assert.deepStrictEqual(toSessions(checkins, [{ id: "u", name: "Sam Lee" }], days).map((s) => s.date), ["2027-01-16"])
})

test("a cutoff never takes more than the time after it", () => {
  const minutes = (signIn, signOut, recorded, cutoffTime) => calcSession({ key: "k", signIn, signOut, minutes: recorded }, { overrides: {}, cutoffTime }).minutes
  assert.deepStrictEqual([minutes("09:00", "12:30", 180, "12:00"), minutes("08:45", "12:15", 180, "11:00"), minutes("10:00", "12:00", 120, "11:00")], [180, 120, 60])
})

test("tidying an old approved request from two screens keeps one entry", () => {
  const tidy = () => { const svc = { entries: [], requests: [{ id: "r1", userId: "u", date: "2026-03-01", minutes: 60, status: "approved" }] }; clearReviewed(svc); return svc.entries[0].id }
  assert.deepStrictEqual([tidy(), tidy()], ["r1", "r1"])
})

test("a rename keeps the name the sheet knows", () => {
  const renamed = (to, checkins, roster, sheetName) => { const a = { id: "u", name: "Sam Smith", sheetName }; renameAccount(a, to, checkins, roster); return [a.name, a.sheetName] }
  const had = [{ userId: "u", byName: "Spreadsheet" }]
  assert.deepStrictEqual(renamed("Sam Lee", had, []), ["Sam Lee", "Sam Smith"])
  assert.deepStrictEqual(renamed("Sam Lee", [], ["sam smith"]), ["Sam Lee", "Sam Smith"])
  assert.deepStrictEqual(renamed("Sam Lee", [], []), ["Sam Lee", undefined]) // the sheet never knew them: fixing a typo stays a fix
  assert.deepStrictEqual(renamed("Sam Lee", had, [], "Sammy"), ["Sam Lee", "Sammy"])
})

test("a row deleted from the sheet takes its hours back; a missing day or sheet does not", () => {
  const checkins = [], people = [{ id: "a", name: "Ada Fox" }, { id: "b", name: "Sam Lee" }]
  const row = (date, name) => ({ date, name, hours: 3, signOut: "" })
  const all = [row("2027-01-09", "Ada Fox"), row("2027-01-09", "Sam Lee"), row("2027-01-16", "Sam Lee")]
  applySignOuts(checkins, people, all)
  checkins.push({ id: "b|2027-01-23", userId: "b", date: "2027-01-23", minutes: 180, byName: "Admin" })
  assert.deepStrictEqual([applySignOuts(checkins, people, []), checkins.length], [false, 4])
  assert.strictEqual(applySignOuts(checkins, people, [row("2027-01-09", "Ada Fox"), row("2027-01-23", "Ada Fox")]), true)
  assert.deepStrictEqual(checkins.map((c) => c.id).sort(), ["a|2027-01-09", "a|2027-01-23", "b|2027-01-16", "b|2027-01-23"])
})

test("admins manage volunteers and themselves; only the root manages admins and roles", () => {
  const admin = { id: "a" }, root = { id: "r", root: true }
  const vol = { id: "v", role: "Volunteer" }, other = { id: "b", role: "Admin" }, self = { id: "a", role: "Admin" }
  assert.deepStrictEqual([accountDenial(admin, vol), accountDenial(admin, self), accountDenial(root, other)], ["", "", ""])
  assert.ok(accountDenial(admin, other))
  assert.ok(accountDenial(admin, vol, "Admin"))
  assert.ok(accountDenial(root, { id: "r", role: "Admin", root: true }, "Volunteer"))
  assert.strictEqual(accountDenial(root, vol, "Admin"), "")
})

test("times typed by hand in the sheet with AM or PM are read", () => {
  const { toMin, fmtTime } = require("../.test-build/service")
  assert.deepStrictEqual(["09:00", "9:00 AM", "12:30 pm", "12:05 a.m.", "1:15:00 PM", "13:00 PM", "soon"].map(toMin), [540, 540, 750, 5, 795, null, null])
  assert.strictEqual(fmtTime("12:30 PM"), "12:30 PM")
})

test("hours are split into the latest Fall and the latest Spring", () => {
  const names = (today) => fallAndSpring(today).map((x) => x.label)
  assert.deepStrictEqual(names("2026-12-23"), ["Spring 2026", "Fall 2026"])
  assert.deepStrictEqual(names("2027-02-01"), ["Fall 2026", "Spring 2027"])
  assert.deepStrictEqual(names("2027-07-01"), ["Fall 2026", "Spring 2027"])
  const lines = [{ kind: "adjust", date: "2026-12-05", minutes: 60 }, { kind: "adjust", date: "2026-03-07", minutes: 30 }, { kind: "adjust", date: "2026-07-11", minutes: 15 }]
  assert.deepStrictEqual(fallAndSpring("2026-12-23").map((x) => minutesIn(lines, x.key)), [30, 60])
})
