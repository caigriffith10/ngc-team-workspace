// ---------- Instructor sign-in (added to the absence script) ----------
// Your link shows the absence form. The same link + ?page=signin shows instructor sign-in.
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.key !== undefined) return feed_(p.key);
  const signin = p.page === 'signin';
  const page = HtmlService.createHtmlOutputFromFile(signin ? 'SignIn' : 'Index')
    .setTitle(signin ? 'NextGen Coders Instructor Attendance' : 'NextGen Coders Absence Report')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  // The workspace app shows the sign-in page inside itself; the absence form stays unframeable.
  return signin ? page.setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL) : page;
}

// Weekly attendance tabs: replaces the sign-in part of the add-on. Kept as plain code so it can be pasted as-is.
const ATT = {
  ZONE: 'America/New_York',
  MAX_RESULTS: 12,
  CLASS_END: '12:00', // signing out before this ticks "Left Early"
  APP_KEY: 'CHANGE-ME-to-a-long-random-phrase', // only needed for the workspace app to read sign-ins
  LIVE: 'This Week',           // the script writes here; don't edit by hand
  RECORD: 'Attendance Record'  // filled every Saturday at 5 PM, one column set per date
};
const HEADERS = ['Date', 'Instructor', 'Present', 'Time In', 'Left Early', 'Time Out'];
const now_ = (format) => Utilities.formatDate(new Date(), ATT.ZONE, format);
const book_ = () => SpreadsheetApp.getActiveSpreadsheet();

function roster_() {
  const sheet = book_().getSheetByName(CONFIG.ROSTER_SHEET);
  if (!sheet) throw new Error('Volunteer Roster tab not found.');
  const rows = sheet.getDataRange().getDisplayValues();
  const head = rows.shift().map((h) => h.trim().toLowerCase());
  const col = (name) => head.indexOf(name);
  if (col('volunteer name') < 0) throw new Error('Required column missing: Volunteer Name');
  const cell = (row, name) => (col(name) < 0 ? '' : String(row[col(name)]).trim());
  return rows
    .filter((r) => cell(r, 'volunteer name') && cell(r, 'active').toLowerCase() !== 'no')
    .map((r) => ({ name: cell(r, 'volunteer name'), role: cell(r, 'role') || 'Volunteer', grade: cell(r, 'grade') }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// The first Saturday that is at least `ahead` days from today (negative looks back).
function saturday_(ahead) {
  const day = new Date();
  day.setDate(day.getDate() + ahead);
  while (Utilities.formatDate(day, ATT.ZONE, 'u') !== '6') day.setDate(day.getDate() + (ahead < 0 ? -1 : 1));
  return Utilities.formatDate(day, ATT.ZONE, 'yyyy-MM-dd');
}

function tab_(name) {
  let sheet = book_().getSheetByName(name);
  if (sheet) return sheet;
  sheet = book_().insertSheet(name, book_().getSheets().length);
  if (name === ATT.LIVE) prepare_(sheet);
  return sheet;
}

function prepare_(sheet) {
  ['A:B', 'D:D', 'F:F'].forEach((column) => sheet.getRange(column).setNumberFormat('@')); // plain text
  sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
  sheet.setFrozenRows(1);
}

// Every data row of a tab, with the two checkbox columns as true/false.
function rows_(sheet) {
  return sheet.getDataRange().getDisplayValues().slice(1)
    .filter((r) => r[0])
    .map((r) => [r[0], r[1], r[2] === 'TRUE', r[3], r[4] === 'TRUE', r[5]]);
}

function write_(sheet, at, rows) {
  if (!rows.length) return;
  // Boxes first: adding one resets it to unchecked, so the values have to be written after.
  sheet.getRange(at, 3, rows.length, 1).insertCheckboxes();
  sheet.getRange(at, 5, rows.length, 1).insertCheckboxes();
  sheet.getRange(at, 1, rows.length, HEADERS.length).setValues(rows);
}

// The record holds one set of 5 columns per class date, with the date on top and 1 empty column between sets.
const SET = 6;

// The title box shows "January 9, 2027"; everywhere else a date is "2027-01-09". Other titles are left as typed.
const title_ = (date) => /^\d{4}-\d{2}-\d{2}$/.test(date) ? Utilities.formatDate(new Date(date + 'T12:00:00'), ATT.ZONE, 'MMMM d, yyyy') : date;
const day_ = (title) => /^[A-Z][a-z]+ \d{1,2}, \d{4}$/.test(title) ? Utilities.formatDate(new Date(title + ' 12:00:00'), ATT.ZONE, 'yyyy-MM-dd') : title;

function sets_(sheet) {
  const data = sheet.getDataRange().getDisplayValues();
  const out = [];
  for (let c = 0; c < data[0].length; c += SET) {
    const date = day_(data[0][c]);
    if (date) out.push({ date: date, col: c + 1, rows: data.slice(2).filter((r) => r[c]).map((r) => [date, r[c], r[c + 1] === 'TRUE', r[c + 2], r[c + 3] === 'TRUE', r[c + 4]]) });
  }
  return out;
}

// Puts a day in the record: a new date gets a new set to the right of the others.
function fileDay_(sheet, date, rows) {
  const sets = sets_(sheet);
  const same = sets.filter((s) => s.date === date)[0];
  const col = same ? same.col : sets.length * SET + 1;
  const people = {};
  (same ? same.rows : []).concat(rows).forEach((r) => { if (!people[r[1]] || r[2]) people[r[1]] = r; });
  const all = Object.keys(people).sort((a, b) => a.localeCompare(b)).map((name) => people[name].slice(1));
  const moreColumns = col + 4 - sheet.getMaxColumns();
  if (moreColumns > 0) sheet.insertColumnsAfter(sheet.getMaxColumns(), moreColumns);
  const moreRows = all.length + 2 - sheet.getMaxRows();
  if (moreRows > 0) sheet.insertRowsAfter(sheet.getMaxRows(), moreRows);
  [0, 2, 4].forEach((i) => sheet.getRange(1, col + i, sheet.getMaxRows(), 1).setNumberFormat('@')); // plain text
  [1, 3].forEach((i) => sheet.getRange(1, col + i, sheet.getMaxRows(), 1).setNumberFormat('General')); // boxes can't live in text cells
  sheet.getRange(1, col).setValue(title_(date));
  sheet.getRange(1, col, 1, 5).merge().setFontWeight('bold').setFontSize(18).setHorizontalAlignment('center')
    .setVerticalAlignment('middle').setBackground('#cfe2f3').setBorder(true, true, true, true, false, false);
  sheet.setRowHeight(1, 46);
  sheet.getRange(2, col, 1, 5).setValues([HEADERS.slice(1)]).setFontWeight('bold');
  sheet.getRange(3, col + 1, all.length, 1).insertCheckboxes();
  sheet.getRange(3, col + 3, all.length, 1).insertCheckboxes();
  sheet.getRange(3, col, all.length, 5).setValues(all);
  sheet.setColumnWidth(col, 150);
  sheet.setFrozenRows(2);
}

function fileDays_(record, rows) {
  const dates = rows.map((r) => r[0]).filter((d, i, list) => list.indexOf(d) === i).sort();
  dates.forEach((date) => fileDay_(record, date, rows.filter((r) => r[0] === date)));
}

// Lists everyone on the roster under this date in "This Week" (only those not already there).
function addDay_(date) {
  const sheet = tab_(ATT.LIVE);
  const listed = rows_(sheet).filter((r) => r[0] === date).map((r) => r[1]);
  const fresh = roster_().filter((v) => listed.indexOf(v.name) < 0).map((v) => [date, v.name, false, '', false, '']);
  write_(sheet, sheet.getLastRow() + 1, fresh);
}

// Moves days up to 'last' from "This Week" into the record.
function archive_(last) {
  const live = tab_(ATT.LIVE);
  const all = rows_(live);
  const done = all.filter((r) => r[0] <= last);
  if (!done.length) return;
  fileDays_(tab_(ATT.RECORD), done);
  SpreadsheetApp.flush(); // saved in the record before it leaves "This Week"
  const old = live.getRange(2, 1, live.getLastRow() - 1, HEADERS.length);
  old.removeCheckboxes();
  old.clearContent();
  write_(live, 2, all.filter((r) => r[0] > last));
}

// Runs by itself on Saturdays at 5 PM (see setup). Only the real timer can run it.
function weeklyRecord(e) {
  const real = e && ScriptApp.getProjectTriggers().some((t) => t.getUniqueId() === String(e.triggerUid));
  if (!real) return;
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    archive_(saturday_(-1));
    // Today is copied, not moved, so someone can still sign out after 5 PM. The next run or sign-in moves it.
    const today = now_('yyyy-MM-dd');
    fileDays_(tab_(ATT.RECORD), rows_(tab_(ATT.LIVE)).filter((r) => r[0] === today));
    addDay_(saturday_(1));
  } finally {
    lock.releaseLock();
  }
}

// Run once from the editor. Safe to run again.
function setup() {
  const book = book_();
  // Reuse the earlier attendance tabs instead of leaving extras behind.
  const oldLog = book.getSheetByName('Sign In Log');
  if (oldLog && !book.getSheetByName(ATT.RECORD) && oldLog.getLastRow() <= 1) {
    oldLog.setName(ATT.RECORD);
    oldLog.clear();
    prepare_(oldLog);
  }
  const oldWeek = book.getSheets().filter((s) => /^Week \d{4}-\d{2}-\d{2}$/.test(s.getName()))[0];
  if (oldWeek && !book.getSheetByName(ATT.LIVE) && !oldWeek.getDataRange().getDisplayValues().slice(1).some((r) => r[1] === 'TRUE' || r[2])) {
    oldWeek.setName(ATT.LIVE);
    oldWeek.clear();
    oldWeek.getDataRange().removeCheckboxes();
    prepare_(oldWeek);
  }
  const record = tab_(ATT.RECORD);
  if (record.getRange(1, 1).getDisplayValue() === 'Date') { // still the old one-long-list layout
    const old = rows_(record);
    record.getDataRange().clearDataValidations();
    record.clear();
    record.setFrozenRows(0);
    fileDays_(record, old);
  }
  const live = tab_(ATT.LIVE);
  // Only Present (C) and Left Early (E) are checkboxes; a reused tab may have had others.
  ['A:B', 'D:D', 'F:F'].forEach((column) => live.getRange(column).clearDataValidations());
  if (!live.getProtections(SpreadsheetApp.ProtectionType.SHEET).length) {
    live.protect().setDescription('Filled in by the sign-in page').setWarningOnly(true);
  }
  addDay_(saturday_(0));
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'weeklyRecord')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('weeklyRecord').timeBased().onWeekDay(ScriptApp.WeekDay.SATURDAY).atHour(17).inTimezone(ATT.ZONE).create();
}

// Today's rows in "This Week". A box ticked by hand counts too.
function today_() {
  const sheet = book_().getSheetByName(ATT.LIVE);
  const today = now_('yyyy-MM-dd');
  const map = {};
  if (sheet) sheet.getDataRange().getDisplayValues().forEach((r, i) => {
    if (i && r[0] === today) map[r[1]] = { row: i + 1, signedIn: r[2] === 'TRUE', signedOut: !!r[5] };
  });
  return map;
}

function searchVolunteers(query) {
  query = String(query || '').trim().toLowerCase();
  if (query.length < 2) return { volunteers: [], totalMatches: 0 };
  const today = today_();
  const matches = roster_()
    .filter((v) => v.name.toLowerCase().indexOf(query) >= 0)
    .map((v) => ({ name: v.name, role: v.role, signedIn: !!(today[v.name] && today[v.name].signedIn), signedOut: !!(today[v.name] && today[v.name].signedOut) }));
  return { volunteers: matches.slice(0, ATT.MAX_RESULTS), totalMatches: matches.length };
}

function checkInVolunteer(name) { return record_(name, 'in'); }
function signOutVolunteer(name) { return record_(name, 'out'); }

function record_(name, action) {
  const person = roster_().filter((v) => v.name === name)[0];
  if (!person) throw new Error('Please select a volunteer from the search results.');
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    archive_(saturday_(-1)); // in case the Saturday timer was missed
    addDay_(now_('yyyy-MM-dd'));
    const sheet = tab_(ATT.LIVE);
    const mine = today_()[person.name];
    if (action === 'in') {
      if (mine.signedIn) return { message: person.name + ' is already signed in.' };
      sheet.getRange(mine.row, 3).setValue(true);
      sheet.getRange(mine.row, 4).setValue(now_('HH:mm'));
      return { message: person.name + ' is now signed in.' };
    }
    if (!mine.signedIn) throw new Error(person.name + ' has not been signed in.');
    if (mine.signedOut) return { message: person.name + ' is already signed out.' };
    const time = now_('HH:mm');
    sheet.getRange(mine.row, 5).setValue(time < ATT.CLASS_END);
    sheet.getRange(mine.row, 6).setValue(time);
    return { message: person.name + ' has been signed out.' };
  } finally {
    lock.releaseLock();
  }
}

// The workspace app reads this: <web app link>?key=YOUR-KEY. Only these fields leave the sheet.
function feed_(key) {
  const ok = key === ATT.APP_KEY && ATT.APP_KEY.indexOf('CHANGE-ME') !== 0;
  const out = [];
  const seen = {}; // today can be in both tabs after 5 PM; "This Week" is read first
  if (ok) {
    const people = {};
    roster_().forEach((v) => { people[v.name] = v; });
    const live = book_().getSheetByName(ATT.LIVE);
    const record = book_().getSheetByName(ATT.RECORD);
    const rows = (live ? rows_(live) : []).concat(record ? [].concat.apply([], sets_(record).map((s) => s.rows)) : []);
    rows.forEach((r) => {
      const person = people[r[1]] || {};
      if (r[2] && !seen[r[0] + r[1]] && (seen[r[0] + r[1]] = true)) out.push({ date: r[0], name: r[1], role: person.role || '', grade: person.grade || '', timeIn: r[3], signOut: r[5] });
    });
    out.sort((a, b) => b.date.localeCompare(a.date));
  }
  // An error, not an empty list, so the app can tell a wrong key from a day with no sign-ins.
  return ContentService.createTextOutput(JSON.stringify(ok ? out : { error: 'Wrong or unset APP_KEY' })).setMimeType(ContentService.MimeType.JSON);
}
