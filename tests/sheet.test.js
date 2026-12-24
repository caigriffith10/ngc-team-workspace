// Runs the attendance script against a pretend Google Sheet.
const fs = require("fs"), assert = require("assert"), path = require("path")
const show = (v) => (v === true ? "TRUE" : v === false ? "FALSE" : String(v))
const tabs = { "Volunteer Roster": [["Volunteer Name", "Active"], ["Sam Lee", "Yes"], ["Ada Fox", "Yes"]], "Attendance Record": [] }
const triggers = []
const set = (name, r, c, v) => { const d = tabs[name]; while (d.length < r) d.push([]); while (d[r - 1].length < c) d[r - 1].push(""); d[r - 1][c - 1] = v }
const get = (name, r, c) => (tabs[name][r - 1] || [])[c - 1] || ""
function sheet(name) {
  const last = () => { let n = tabs[name].length; while (n && !(tabs[name][n - 1] || []).some(Boolean)) n--; return n }
  const grid = () => { const w = Math.max(1, ...tabs[name].map((r) => r.length)); return Array.from({ length: Math.max(1, last()) }, (_, i) => Array.from({ length: w }, (_, j) => get(name, i + 1, j + 1))) }
  const s = {
    getName: () => name, setName: (n) => { tabs[n] = tabs[name]; delete tabs[name]; name = n },
    clear: () => { tabs[name].length = 0 }, getLastRow: last, getMaxColumns: () => 26, getMaxRows: () => 1000,
    insertColumnsAfter() {}, insertColumnsBefore: (c, n) => tabs[name].forEach((r) => { if (r.length >= c) r.splice(c - 1, 0, ...Array(n).fill("")) }), insertRowsAfter() {}, setRowHeight() {}, setFrozenRows() {}, setColumnWidth() {}, getProtections: () => [],
    protect: () => ({ setDescription: () => ({ setWarningOnly() {} }) }),
    getDataRange: () => ({ getDisplayValues: grid, clearDataValidations() {}, removeCheckboxes() {} }),
    getRange: (a, b, rows = 1, cols = 1) => {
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
const maker = (fn) => { const c = { timeBased: () => c, onWeekDay: () => c, atHour: () => c, inTimezone: () => c, create: () => triggers.push({ getHandlerFunction: () => fn, getUniqueId: () => "77" }) }; return c }
global.ScriptApp = { WeekDay: {}, getProjectTriggers: () => triggers.slice(), deleteTrigger: (t) => triggers.splice(triggers.indexOf(t), 1), newTrigger: maker }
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
const api = new Function("const CONFIG = { ROSTER_SHEET: 'Volunteer Roster' };" + body + "; return { setup, fridayLog, classDates_, searchVolunteers, checkInVolunteer, signOutVolunteer, feed_ }")()
const rec = (r, c, n) => Array.from({ length: n }, (_, j) => get("Attendance Record", r, c + j))

api.setup(); api.setup()
assert.strictEqual(triggers.length, 1)
const title = (c) => get("Attendance Record", 1, c)
const friday = () => api.fridayLog({ triggerUid: "77" })

// Today's test sign-in goes in "TEST" and never counts.
today = new Date(2026, 11, 23); api.checkInVolunteer("Sam Lee")
assert.strictEqual(title(1), "TEST")
assert.deepStrictEqual(rec(4, 1, 3), ["Sam Lee", "TRUE", "09:00"])
assert.deepStrictEqual(JSON.parse(api.feed_("k")), [])

// Friday makes Saturday's block at A1; sign-ins fill it; older blocks move right.
today = new Date(2026, 11, 25); api.fridayLog(); assert.strictEqual(title(1), "TEST") // not the real timer
friday()
assert.strictEqual(title(1), "December 26, 2026")
assert.strictEqual(title(7), "TEST")
assert.deepStrictEqual(rec(4, 7, 3), ["Sam Lee", "TRUE", "09:00"])
today = new Date(2026, 11, 26); clock = "09:05"; api.checkInVolunteer("Ada Fox")
clock = "10:30"; api.signOutVolunteer("Ada Fox")
assert.deepStrictEqual(rec(3, 1, 5), ["Ada Fox", "TRUE", "09:05", "TRUE", "10:30"])
assert.strictEqual(api.searchVolunteers("ada").volunteers[0].signedOut, true)
assert.throws(() => api.signOutVolunteer("Sam Lee"), /not been signed in/)

// A box ticked by hand counts.
set("Attendance Record", 4, 2, "TRUE")
assert.deepStrictEqual(JSON.parse(api.feed_("k")).map((r) => r.date + " " + r.name), ["2026-12-26 Ada Fox", "2026-12-26 Sam Lee"])
assert.ok(!Array.isArray(JSON.parse(api.feed_("wrong"))))

// With a schedule, only listed dates count; the Friday before a skipped week makes nothing.
tabs["Class Schedule"].push(["Saturday, January 9, 2027"], ["1/16/2027"])
today = new Date(2027, 0, 1)
assert.deepStrictEqual(api.classDates_(), ["2027-01-09", "2027-01-16"])
friday(); assert.strictEqual(title(1), "December 26, 2026")
today = new Date(2027, 0, 8); friday(); assert.strictEqual(title(1), "January 9, 2027")
assert.strictEqual(title(7), "December 26, 2026")
console.log("attendance record passes")
