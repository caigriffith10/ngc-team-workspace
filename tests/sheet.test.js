// Runs the attendance script against a pretend Google Sheet.
const fs = require("fs"), assert = require("assert"), path = require("path")
const show = (v) => (v === true ? "TRUE" : v === false ? "FALSE" : String(v))
const tabs = { "Volunteer Roster": [["Volunteer Name", "Active"], ["Sam Lee", "Yes"], ["Ada Fox", "Yes"]], "Attendance Record": [], "Service Hours": [["Date", "Instructor", "Hours", "Time In", "Time Out"]] }
const triggers = []
const set = (name, r, c, v) => { const d = tabs[name]; while (d.length < r) d.push([]); while (d[r - 1].length < c) d[r - 1].push(""); d[r - 1][c - 1] = v }
const get = (name, r, c) => (tabs[name][r - 1] || [])[c - 1] || ""
function sheet(name) {
  const last = () => { let n = tabs[name].length; while (n && !(tabs[name][n - 1] || []).some(Boolean)) n--; return n }
  const grid = () => { const w = Math.max(1, ...tabs[name].map((r) => r.length)); return Array.from({ length: Math.max(1, last()) }, (_, i) => Array.from({ length: w }, (_, j) => get(name, i + 1, j + 1))) }
  const s = {
    getName: () => name, getLastColumn: () => Math.max(0, ...tabs[name].map((r) => r.reduce((n, v, i) => (v ? i + 1 : n), 0))), setName: (n) => { tabs[n] = tabs[name]; delete tabs[name]; name = n },
    clear: () => { tabs[name].length = 0 }, getLastRow: last, getMaxColumns: () => 26, getMaxRows: () => 1000,
    insertColumnsAfter() {}, insertColumnsBefore: (c, n) => tabs[name].forEach((r) => { if (r.length >= c) r.splice(c - 1, 0, ...Array(n).fill("")) }), insertRowsAfter() {}, setRowHeight() {}, setFrozenRows() {}, setColumnWidth() {}, getProtections: () => [],
    protect: () => ({ setDescription: () => ({ setWarningOnly() {} }) }),
    getDataRange: () => ({ getDisplayValues: grid, clearDataValidations() {}, removeCheckboxes() {} }),
    getRange: (a, b, rows = 1, cols = 1) => {
      if (a === "A:A") return { setNumberFormat() {} }
      const range = {
        setNumberFormat: () => range, merge: () => range, setFontWeight: () => range, setHorizontalAlignment: () => range,
        setFontSize: () => range, setVerticalAlignment: () => range, setBackground: () => range, setBorder: () => range,
        clearDataValidations: () => range, removeCheckboxes: () => range, breakApart: () => range, clearFormat: () => range,
        getDisplayValue: () => get(name, a, b),
        setValue: (v) => { set(name, a, b, show(v)); return range },
        setValues: (v) => { v.forEach((r, i) => r.forEach((x, j) => set(name, a + i, b + j, show(x)))); return range },
        insertCheckboxes: () => { for (let i = 0; i < rows; i++) set(name, a + i, b, "FALSE"); return range }, // Google resets them
        clearContent: () => { for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) set(name, a + i, b + j, ""); return range },
      }
      return range
    },
  }
  return s
}
global.SpreadsheetApp = { flush() {}, ProtectionType: {}, getActiveSpreadsheet: () => ({ getSheetByName: (n) => (tabs[n] ? sheet(n) : null), insertSheet: (n) => { tabs[n] = []; return sheet(n) }, getSheets: () => Object.keys(tabs).map(sheet) }) }
let ids = 0
const maker = (fn) => { const c = { nearMinute: () => c, timeBased: () => c, everyDays: () => c, atHour: () => c, inTimezone: () => c, create: () => triggers.push({ getHandlerFunction: () => fn, getUniqueId: ((id) => () => id)(fn === "fridayLog" ? "77" : String(++ids)) }) }; return c }
global.ScriptApp = { getProjectTriggers: () => triggers.slice(), deleteTrigger: (t) => triggers.splice(triggers.indexOf(t), 1), newTrigger: maker }
let today = new Date(2026, 11, 26), clock = "09:00"
const RealDate = Date
global.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [today.getTime()])) } }
const ymd = (d) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-")
const long = (d) => d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })
global.Utilities = { formatDate: (d, _z, f) => (f === "HH:mm" ? clock : f === "yyyy" ? String(d.getFullYear()) : f === "u" ? String(d.getDay() || 7) : f === "MMMM d, yyyy" ? long(d) : ymd(d)) }
global.PropertiesService = { getScriptProperties: () => ({ getProperty: (name) => (name === "APP_KEY" ? "k" : null) }) }
global.LockService = { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) }
global.ContentService = { createTextOutput: (s) => ({ setMimeType: () => s }), MimeType: {} }
const src = fs.readFileSync(path.join(__dirname, "../scripts/volunteer-signin/Code.gs"), "utf8").replace(/\r\n/g, "\n")
const body = src.slice(src.indexOf("/** Names for the absence form"), src.indexOf("/** Validate and record")) + src.slice(src.indexOf("const ATT = {"))
const api = new Function("const CONFIG = { ROSTER_SHEET: 'Volunteer Roster' };" + body + "; return { setup, fridayLog, classDates_, getActiveVolunteers, listVolunteers, undoSignOut, undoSignIn, checkInVolunteer, signOutVolunteer, signOutAll, closeDay, feed_ }")()
const rec = (r, c, n) => Array.from({ length: n }, (_, j) => get("Attendance Record", r, c + j))

api.setup(); api.setup()
// The old log moves to "Hours Log" and "Service Hours" becomes the two-column totals.
assert.strictEqual(tabs["Hours Log"][0][0], "Date")
assert.deepStrictEqual(tabs["Service Hours"].map((r) => r[0]), ["Instructor", "Ada Fox", "Sam Lee"])
assert.deepStrictEqual(tabs["Service Hours"][0], ["Instructor", "Total Service Hours"])
assert.strictEqual(get("Service Hours", 3, 2), "=SUMIF('Hours Log'!$B$2:$B,$A3,'Hours Log'!$C$2:$C)")
assert.deepStrictEqual(JSON.parse(api.feed_("k", "names")).names, ["Ada Fox", "Sam Lee"])
assert.strictEqual(triggers.length, 3)
// Every roster name is listed once on "App Users"; the username column is typed by a person.
assert.deepStrictEqual(tabs["App Users"], [["Name", "App Username"], ["Ada Fox", ""], ["Sam Lee", ""]])
// The web page can call setup too, so running it again must not reset the timers.
const before_ids = triggers.map((t) => t.getUniqueId()); api.setup(); assert.deepStrictEqual(triggers.map((t) => t.getUniqueId()), before_ids)
const timer = (fn) => ({ triggerUid: triggers.find((x) => x.getHandlerFunction() === fn).getUniqueId() })
const title = (c) => get("Attendance Record", 1, c)
const friday = () => api.fridayLog({ triggerUid: "77" })

// Today's test sign-in goes in "TEST" and never counts.
today = new Date(2026, 11, 23); api.checkInVolunteer("Sam Lee")
assert.strictEqual(title(1), "TEST")
assert.deepStrictEqual(rec(4, 1, 3), ["Sam Lee", "TRUE", "09:00"])
assert.deepStrictEqual(JSON.parse(api.feed_("k")), [])
// The TEST block shows the real time between, any hour of the day, so it can be tried out.
const testBox = () => [6, 7].map((r) => rec(r, 1, 2))
clock = "19:00"; api.checkInVolunteer("Ada Fox"); clock = "19:30"; api.signOutVolunteer("Ada Fox")
assert.deepStrictEqual(testBox(), [["Service Hours", ""], ["Ada Fox", "0.5"]])
api.undoSignOut("Ada Fox"); api.undoSignIn("Ada Fox"); clock = "09:00"
assert.deepStrictEqual(testBox(), [["", ""], ["", ""]])

// Friday makes Saturday's block at A1; sign-ins fill it; older blocks move right.
today = new Date(2026, 11, 25); api.fridayLog(); assert.strictEqual(title(1), "TEST") // not the real timer
friday()
assert.strictEqual(title(1), "December 26, 2026")
assert.strictEqual(title(7), "TEST")
assert.deepStrictEqual(rec(4, 7, 3), ["Sam Lee", "TRUE", "09:00"])
today = new Date(2026, 11, 26); clock = "09:05"; api.checkInVolunteer("Ada Fox")
clock = "10:30"; api.signOutVolunteer("Ada Fox")
assert.deepStrictEqual(rec(3, 1, 5), ["Ada Fox", "TRUE", "09:05", "TRUE", "10:30"])
// Signing out shows the time right away, under the day's names.
const box = () => [6, 7, 8].map((r) => rec(r, 1, 2))
assert.deepStrictEqual(box(), [["Service Hours", ""], ["Ada Fox", "1.42"], ["Total", "1.42"]])
assert.deepStrictEqual(api.listVolunteers(), [{ name: "Ada Fox", signedIn: true, signedOut: true }, { name: "Sam Lee", signedIn: false, signedOut: false }])
// A sign-out can be undone while class is on: both cells are cleared and they are on site again.
assert.match(api.undoSignOut("Ada Fox").message, /undone/)
assert.deepStrictEqual(rec(3, 1, 5), ["Ada Fox", "TRUE", "09:05", "FALSE", ""])
assert.deepStrictEqual(box(), [["", ""], ["", ""], ["", ""]])
assert.match(api.undoSignOut("Ada Fox").message, /not signed out/)
// A sign-in can be undone too, once any sign-out is undone first.
assert.match(api.undoSignIn("Ada Fox").message, /undone/)
assert.deepStrictEqual(rec(3, 1, 5), ["Ada Fox", "FALSE", "", "FALSE", ""])
assert.match(api.undoSignIn("Ada Fox").message, /not signed in/)
clock = "09:05"; api.checkInVolunteer("Ada Fox"); clock = "10:30"; api.signOutVolunteer("Ada Fox")
assert.throws(() => api.undoSignIn("Ada Fox"), /sign-out first/)
clock = "12:30"; assert.throws(() => api.undoSignOut("Ada Fox"), /Class is over/); clock = "10:30"
assert.throws(() => api.signOutVolunteer("Sam Lee"), /not been signed in/)

// A box ticked by hand counts.
set("Attendance Record", 4, 2, "TRUE")
// Nothing reaches the app until the day is closed; 12:30 signs out whoever is left.
assert.deepStrictEqual(JSON.parse(api.feed_("k")), [])
api.signOutAll(); api.closeDay() // not the real timers
assert.strictEqual(get("Attendance Record", 4, 5), "")
api.signOutAll(timer("signOutAll"))
assert.deepStrictEqual([get("Attendance Record", 3, 5), get("Attendance Record", 4, 5)], ["10:30", "12:30"])
api.closeDay(timer("closeDay")); api.closeDay(timer("closeDay"))
assert.deepStrictEqual(JSON.parse(api.feed_("k")).map((r) => [r.date, r.name, r.hours]), [["2026-12-26", "Ada Fox", 1.42], ["2026-12-26", "Sam Lee", 3]])
// The closed day gets a box under the names (twice over changes nothing), and the semester tab lists everyone.
assert.deepStrictEqual([3, 4, 6, 7, 8, 9].map((r) => rec(r, 1, 1)[0]), ["Ada Fox", "Sam Lee", "Service Hours", "Ada Fox", "Sam Lee", "Total"])
assert.deepStrictEqual([rec(7, 2, 1)[0], rec(9, 2, 1)[0]], ["1.42", "4.42"])
assert.deepStrictEqual(api.listVolunteers().map((v) => v.name), ["Ada Fox", "Sam Lee"]) // the box under the names is not people
assert.deepStrictEqual(tabs["Hours Fall 2026"].map((r) => r[0]), ["Instructor", "Ada Fox", "Sam Lee"])
assert.ok(get("Hours Fall 2026", 2, 2).includes('>="2026-08-01"') && get("Hours Fall 2026", 2, 2).includes("=$A2)"))
// A 5 PM run Google dropped is made up on a later day; a row deleted by hand stays deleted.
const logged = tabs["Hours Log"]
tabs["Hours Log"] = [logged[0].slice()]
today = new Date(2026, 11, 27); api.closeDay(timer("closeDay")); api.closeDay(timer("closeDay"))
assert.deepStrictEqual(JSON.parse(api.feed_("k")).map((r) => [r.date, r.name, r.hours]), [["2026-12-26", "Ada Fox", 1.42], ["2026-12-26", "Sam Lee", 3]])
tabs["Hours Log"].splice(1, 1); api.closeDay(timer("closeDay"))
assert.strictEqual(tabs["Hours Log"].length, 2)
tabs["Hours Log"] = logged; today = new Date(2026, 11, 26)
// Sheet changes are saved before the next person gets the lock.
const calls = []; const plainLock = global.LockService
SpreadsheetApp.flush = () => calls.push("flush")
global.LockService = { getScriptLock: () => ({ waitLock() {}, releaseLock: () => calls.push("release") }) }
api.signOutVolunteer("Sam Lee"); api.signOutAll(timer("signOutAll")); api.closeDay(timer("closeDay"))
assert.deepStrictEqual(calls, ["flush", "release", "flush", "release", "flush", "release"])
global.LockService = plainLock
clock = "13:00"; tabs["Volunteer Roster"].push(["Late Person", "Yes"]); assert.throws(() => api.checkInVolunteer("Late Person"), /Class is over/); tabs["Volunteer Roster"].pop(); clock = "09:00"
assert.ok(!Array.isArray(JSON.parse(api.feed_("wrong"))))

// With a schedule, only listed dates count; the Friday before a skipped week makes nothing.
tabs["Class Schedule"].push(["01/09/27"], ["1/16/2027"])
today = new Date(2027, 0, 1)
assert.deepStrictEqual(api.classDates_(), ["2027-01-09", "2027-01-16"])
friday(); assert.strictEqual(title(1), "December 26, 2026")
today = new Date(2027, 0, 8); friday(); assert.strictEqual(title(1), "January 9, 2027")
assert.strictEqual(title(7), "December 26, 2026")
assert.ok(tabs["Hours Spring 2027"])
// The schedule tab is one mm/dd/yy column: repeats count once, anything else is reported.
assert.strictEqual(tabs["Class Schedule"][0][0], "Import Dates (mm/dd/yy, like 11/14/26)")
tabs["Class Schedule"].push(["01/23/2027"], ["1/23/27"], ["2/30/27"], ["Jan 30, 2027"], ["1/30"])
assert.deepStrictEqual(JSON.parse(api.feed_("k", "schedule")), { dates: ["2027-01-09", "2027-01-16", "2027-01-23"], bad: ["Row 6: 2/30/27", "Row 7: Jan 30, 2027", "Row 8: 1/30"] })
assert.ok(!JSON.parse(api.feed_("wrong", "schedule")).dates)
// Totals whose formulas broke (the log tab was deleted) are written again on the next run.
tabs["Service Hours"][1][1] = "#REF!"
api.setup()
assert.strictEqual(get("Service Hours", 2, 2), "=SUMIF('Hours Log'!$B$2:$B,$A2,'Hours Log'!$C$2:$C)")
// No class today: sign-in is closed.
today = new Date(2027, 0, 12); assert.throws(() => api.checkInVolunteer("Sam Lee"), /no class today/)
// A blank "Active" cell counts as active on both forms.
tabs["Volunteer Roster"].push(["New Person", ""])
assert.ok(api.getActiveVolunteers().includes("New Person"))
// A new roster name is added to "App Users", typed usernames stay, and the hours feed carries them.
tabs["App Users"][2][1] = "slee"
api.setup()
assert.deepStrictEqual(tabs["App Users"].slice(1), [["Ada Fox", ""], ["Sam Lee", "slee"], ["New Person", ""]])
const fed = JSON.parse(api.feed_("k"))
assert.ok(fed.some((r) => r.name === "Sam Lee"))
assert.ok(fed.every((r) => r.username === (r.name === "Sam Lee" ? "slee" : "")))
// An inserted row or column stops writes instead of covering old records.
const before = JSON.stringify(tabs["Attendance Record"])
tabs["Attendance Record"].unshift([])
today = new Date(2027, 0, 16); assert.throws(() => api.checkInVolunteer("Sam Lee"), /moved cells/)
tabs["Attendance Record"].shift()
assert.strictEqual(JSON.stringify(tabs["Attendance Record"]), before)
tabs["Attendance Record"].forEach((r) => r.splice(1, 0, ""))
assert.throws(() => api.checkInVolunteer("Sam Lee"), /moved cells/)
console.log("attendance record passes")
