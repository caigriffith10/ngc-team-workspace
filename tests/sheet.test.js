// Runs the attendance script against a pretend Google Sheet.
const fs = require("fs"), assert = require("assert"), path = require("path")
const show = (v) => (v === true ? "TRUE" : v === false ? "FALSE" : String(v))
const tabs = { "Volunteer Roster": [["Volunteer Name", "Active"], ["Sam Lee", "Yes"], ["Ada Fox", "Yes"]], "Attendance Record": [["Date", "Instructor", "Present", "Time In", "Left Early", "Time Out"]] }
const triggers = []
const set = (name, r, c, v) => { const d = tabs[name]; while (d.length < r) d.push([]); while (d[r - 1].length < c) d[r - 1].push(""); d[r - 1][c - 1] = v }
const get = (name, r, c) => (tabs[name][r - 1] || [])[c - 1] || ""
function sheet(name) {
  const last = () => { let n = tabs[name].length; while (n && !(tabs[name][n - 1] || []).some(Boolean)) n--; return n }
  const grid = () => { const w = Math.max(1, ...tabs[name].map((r) => r.length)); return Array.from({ length: Math.max(1, last()) }, (_, i) => Array.from({ length: w }, (_, j) => get(name, i + 1, j + 1))) }
  const s = {
    getName: () => name, setName: (n) => { tabs[n] = tabs[name]; delete tabs[name]; name = n },
    clear: () => { tabs[name].length = 0 }, getLastRow: last, getMaxColumns: () => 26, getMaxRows: () => 1000,
    insertColumnsAfter() {}, insertRowsAfter() {}, setRowHeight() {}, setFrozenRows() {}, setColumnWidth() {}, getProtections: () => [],
    protect: () => ({ setDescription: () => ({ setWarningOnly() {} }) }),
    getDataRange: () => ({ getDisplayValues: grid, clearDataValidations() {}, removeCheckboxes() {} }),
    getRange: (a, b, rows = 1, cols = 1) => {
      const range = {
        setNumberFormat: () => range, merge: () => range, setFontWeight: () => range, setHorizontalAlignment: () => range,
        setFontSize: () => range, setVerticalAlignment: () => range, setBackground: () => range, setBorder: () => range,
        clearDataValidations: () => range, removeCheckboxes: () => range,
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
const chain = { timeBased: () => chain, onWeekDay: () => chain, atHour: () => chain, inTimezone: () => chain, create: () => triggers.push({ getHandlerFunction: () => "weeklyRecord", getUniqueId: () => "77" }) }
global.ScriptApp = { WeekDay: {}, getProjectTriggers: () => triggers.slice(), deleteTrigger: (t) => triggers.splice(triggers.indexOf(t), 1), newTrigger: () => chain }
let today = new Date(2026, 11, 26), clock = "09:00"
const RealDate = Date
global.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [today.getTime()])) } }
const ymd = (d) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-")
const long = (d) => d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })
global.Utilities = { formatDate: (d, _z, f) => (f === "HH:mm" ? clock : f === "u" ? String(d.getDay() || 7) : f === "MMMM d, yyyy" ? long(d) : ymd(d)) }
global.LockService = { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) }
global.ContentService = { createTextOutput: (s) => ({ setMimeType: () => s }), MimeType: {} }
const src = fs.readFileSync(path.join(__dirname, "../scripts/volunteer-signin/AbsenceAddOn.gs"), "utf8").replace(/\r\n/g, "\n")
const body = src.slice(src.indexOf("const ATT = {")).replace("'CHANGE-ME-to-a-long-random-phrase'", "'k'")
const api = new Function("const CONFIG = { ROSTER_SHEET: 'Volunteer Roster' };" + body + "; return { setup, weeklyRecord, checkInVolunteer, signOutVolunteer, feed_ }")()
const rec = (r, c, n) => Array.from({ length: n }, (_, j) => get("Attendance Record", r, c + j))

api.setup()
assert.strictEqual(get("Attendance Record", 1, 1), "") // the old empty list layout is gone
api.checkInVolunteer("Sam Lee"); clock = "10:30"; api.signOutVolunteer("Sam Lee")
api.weeklyRecord({ triggerUid: "77" })
today = new Date(2027, 0, 2); clock = "09:05"; api.checkInVolunteer("Ada Fox")
clock = "17:00"; api.weeklyRecord({ triggerUid: "77" })

assert.strictEqual(get("Attendance Record", 1, 1), "December 26, 2026")
assert.strictEqual(get("Attendance Record", 1, 7), "January 2, 2027") // new date, to the right
assert.deepStrictEqual(rec(2, 1, 7), ["Instructor", "Present", "Time In", "Left Early", "Time Out", "", "Instructor"]) // one empty column
assert.deepStrictEqual(rec(4, 1, 5), ["Sam Lee", "TRUE", "09:00", "TRUE", "10:30"]) // ticks survive the move
assert.deepStrictEqual(rec(3, 7, 5), ["Ada Fox", "TRUE", "09:05", "FALSE", ""])
assert.strictEqual(tabs["Attendance Record"].length, 4) // dates sit side by side, not stacked
assert.deepStrictEqual(JSON.parse(api.feed_("k")).map((r) => r.date + " " + r.name), ["2027-01-02 Ada Fox", "2026-12-26 Sam Lee"])
// Signing out after the 5 PM filing still works, and the next sign-in carries it into the record.
clock = "17:10"; assert.match(api.signOutVolunteer("Ada Fox").message, /signed out/)
today = new Date(2027, 0, 9); clock = "09:00"; api.checkInVolunteer("Sam Lee")
assert.deepStrictEqual(rec(3, 7, 5), ["Ada Fox", "TRUE", "09:05", "FALSE", "17:10"])
assert.ok(!Array.isArray(JSON.parse(api.feed_("wrong"))))


// A hand-typed block such as "TEST" stays put and does not stop later dates from being filed.
today = new Date(2027, 0, 16); clock = "09:00"
global.__rec = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Attendance Record")
global.__rec.getRange(1, 1).setValue("TEST")
api.checkInVolunteer("Ada Fox"); api.weeklyRecord({ triggerUid: "77" })
assert.strictEqual(get("Attendance Record", 1, 1), "TEST")
assert.ok([7, 13, 19].some((c) => get("Attendance Record", 1, c) === "January 16, 2027"))
console.log("typed titles survive")
