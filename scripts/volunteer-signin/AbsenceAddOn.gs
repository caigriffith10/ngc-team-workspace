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
  RECORD: 'Attendance Record', // one column set per class date, newest at A1; safe to tick by hand
  SCHEDULE: 'Class Schedule',  // class dates in column A; with none coming up, every Saturday counts
  TEST_DAY: '2026-12-23'       // the "TEST" block: takes sign-ins this one day and never counts as hours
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

function tab_(name) {
  let sheet = book_().getSheetByName(name);
  if (sheet) return sheet;
  sheet = book_().insertSheet(name, book_().getSheets().length);
  if (name === ATT.SCHEDULE) {
    sheet.getRange('A:A').setNumberFormat('@'); // plain text
    sheet.getRange(1, 1).setValue('Class Date').setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// The next 8 Saturdays (New York time), today included.
function upcomingSaturdays_() {
  const day = new Date(now_('yyyy-MM-dd') + 'T12:00:00');
  day.setDate(day.getDate() + (6 - day.getDay()));
  const out = [];
  for (let i = 0; i < 8; i++, day.setDate(day.getDate() + 7)) out.push(Utilities.formatDate(day, ATT.ZONE, 'yyyy-MM-dd'));
  return out;
}

// Reads "2027-01-09", "1/9/2027" or "Saturday, January 9, 2027"; anything without a year is skipped.
function date_(text) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const d = new Date(text + ' 12:00:00');
  return /\d{4}/.test(text) && !isNaN(d) ? Utilities.formatDate(d, ATT.ZONE, 'yyyy-MM-dd') : '';
}

// The next class dates, from the "Class Schedule" tab when it has any.
function classDates_() {
  const sheet = book_().getSheetByName(ATT.SCHEDULE);
  const today = now_('yyyy-MM-dd');
  const listed = (sheet ? sheet.getDataRange().getDisplayValues() : []).map((r) => date_(r[0])).filter((d) => d && d >= today).sort();
  return listed.length ? listed.slice(0, 8) : upcomingSaturdays_();
}

// The record holds one set of 5 columns per class date, with the date on top and 1 empty column between sets.
const SET = 6;

// The title box shows "January 9, 2027"; everywhere else a date is "2027-01-09". Other titles are left as typed.
const title_ = (date) => date === ATT.TEST_DAY ? 'TEST' : /^\d{4}-\d{2}-\d{2}$/.test(date) ? Utilities.formatDate(new Date(date + 'T12:00:00'), ATT.ZONE, 'MMMM d, yyyy') : date;
const day_ = (title) => title === 'TEST' ? ATT.TEST_DAY : /^[A-Z][a-z]+ \d{1,2}, \d{4}$/.test(title) ? Utilities.formatDate(new Date(title + ' 12:00:00'), ATT.ZONE, 'yyyy-MM-dd') : title;

function sets_(sheet) {
  const data = sheet.getDataRange().getDisplayValues();
  const out = [];
  for (let c = 0; c < data[0].length; c += SET) {
    const date = day_(data[0][c]);
    if (!date) continue;
    const rows = [];
    data.forEach((r, i) => {
      if (i > 1 && r[c]) rows.push(Object.assign([date, r[c], r[c + 1] === 'TRUE', r[c + 2], r[c + 3] === 'TRUE', r[c + 4]], { row: i + 1 }));
    });
    out.push({ date: date, col: c + 1, rows: rows });
  }
  return out;
}

// Puts a day in the record. A new date goes in front of the older ones, so the newest sits at A1.
function fileDay_(sheet, date, rows) {
  const sets = sets_(sheet);
  const same = sets.filter((s) => s.date === date)[0];
  let col = same && same.col;
  if (!same) {
    const older = sets.filter((s) => !(/^\d/.test(s.date) && s.date > date))[0];
    col = older ? older.col : sets.length * SET + 1;
    if (older) {
      sheet.insertColumnsBefore(col, SET);
      const space = sheet.getRange(1, col, sheet.getMaxRows(), SET);
      space.breakApart().clearDataValidations().clearFormat();
    }
  }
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

// The set for a date, made if needed, listing everyone on the roster.
function block_(date) {
  const sheet = tab_(ATT.RECORD);
  const find = () => sets_(sheet).filter((s) => s.date === date)[0];
  const blank = roster_().map((v) => [date, v.name, false, '', false, '']);
  const set = find();
  if (set && blank.every((r) => set.rows.some((x) => x[1] === r[1]))) return { sheet: sheet, set: set };
  fileDay_(sheet, date, blank);
  return { sheet: sheet, set: find() };
}

// Runs by itself on Fridays (see setup) and makes tomorrow's block if it is a class day.
function fridayLog(e) {
  const real = e && ScriptApp.getProjectTriggers().some((t) => t.getUniqueId() === String(e.triggerUid));
  if (!real) return;
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const day = new Date();
    day.setDate(day.getDate() + 1);
    const tomorrow = Utilities.formatDate(day, ATT.ZONE, 'yyyy-MM-dd');
    if (classDates_().indexOf(tomorrow) >= 0) block_(tomorrow);
  } finally {
    lock.releaseLock();
  }
}

// Run once from the editor. Safe to run again.
function setup() {
  tab_(ATT.SCHEDULE);
  tab_(ATT.RECORD);
  ScriptApp.getProjectTriggers()
    .filter((t) => ['weeklyRecord', 'fridayLog'].indexOf(t.getHandlerFunction()) >= 0)
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('fridayLog').timeBased().onWeekDay(ScriptApp.WeekDay.FRIDAY).atHour(6).inTimezone(ATT.ZONE).create();
}

// Today's rows in the record. A box ticked by hand counts too.
function today_() {
  const sheet = book_().getSheetByName(ATT.RECORD);
  const today = now_('yyyy-MM-dd');
  const map = {};
  (sheet ? sets_(sheet) : []).filter((s) => s.date === today).forEach((s) => s.rows.forEach((r) => {
    map[r[1]] = { row: r.row, col: s.col, signedIn: r[2], signedOut: !!r[5] };
  }));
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
    let mine = today_()[person.name];
    if (action === 'out' && !(mine && mine.signedIn)) throw new Error(person.name + ' has not been signed in.');
    if (action === 'in') {
      if (mine && mine.signedIn) return { message: person.name + ' is already signed in.' };
      const sheet = block_(now_('yyyy-MM-dd')).sheet;
      mine = today_()[person.name];
      sheet.getRange(mine.row, mine.col + 1).setValue(true);
      sheet.getRange(mine.row, mine.col + 2).setValue(now_('HH:mm'));
      return { message: person.name + ' is now signed in.' };
    }
    if (mine.signedOut) return { message: person.name + ' is already signed out.' };
    const time = now_('HH:mm');
    const sheet = tab_(ATT.RECORD);
    sheet.getRange(mine.row, mine.col + 3).setValue(time < ATT.CLASS_END);
    sheet.getRange(mine.row, mine.col + 4).setValue(time);
    return { message: person.name + ' has been signed out.' };
  } finally {
    lock.releaseLock();
  }
}

// The workspace app reads this: <web app link>?key=YOUR-KEY. Only these fields leave the sheet.
function feed_(key) {
  const ok = key === ATT.APP_KEY && ATT.APP_KEY.indexOf('CHANGE-ME') !== 0;
  const out = [];
  const record = ok && book_().getSheetByName(ATT.RECORD);
  if (record) {
    const people = {};
    roster_().forEach((v) => { people[v.name] = v; });
    sets_(record).filter((s) => s.date !== ATT.TEST_DAY).forEach((s) => s.rows.forEach((r) => {
      const person = people[r[1]] || {};
      if (r[2]) out.push({ date: r[0], name: r[1], role: person.role || '', grade: person.grade || '', timeIn: r[3], signOut: r[5] });
    }));
    out.sort((a, b) => b.date.localeCompare(a.date));
  }
  // An error, not an empty list, so the app can tell a wrong key from a day with no sign-ins.
  return ContentService.createTextOutput(JSON.stringify(ok ? out : { error: 'Wrong or unset APP_KEY' })).setMimeType(ContentService.MimeType.JSON);
}
