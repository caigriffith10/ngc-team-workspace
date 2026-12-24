
const CONFIG = {
  ABSENCE_SHEET: 'Absence Log',
  ROSTER_SHEET: 'Volunteer Roster',

  HEADERS: [
    'Volunteer Name',
    'Absence Date',
    'Reason',
    'Status',
    'Submitted At'
  ],

  get DATES() { return classDates_(); }
};

function getClassDates() {
  return CONFIG.DATES;
}

/**
 * Run once to create the tabs and headers if they don't exist.
 * Existing tabs with data are not overwritten.
 */
function setupAbsenceLog() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  let absenceSheet = ss.getSheetByName(CONFIG.ABSENCE_SHEET);

  if (!absenceSheet) {
    absenceSheet = ss.insertSheet(CONFIG.ABSENCE_SHEET);
  }

  if (absenceSheet.getLastRow() === 0) {
    absenceSheet
      .getRange(1, 1, 1, CONFIG.HEADERS.length)
      .setValues([CONFIG.HEADERS]);

    absenceSheet.setFrozenRows(1);
    absenceSheet.getRange('A1:E1').setFontWeight('bold');
    absenceSheet.getRange('B:B').setNumberFormat('MMMM d, yyyy');
    absenceSheet
      .getRange('E:E')
      .setNumberFormat('MMM d, yyyy h:mm:ss AM/PM');
  }

  let rosterSheet = ss.getSheetByName(CONFIG.ROSTER_SHEET);

  if (!rosterSheet) {
    rosterSheet = ss.insertSheet(CONFIG.ROSTER_SHEET);
  }

  if (rosterSheet.getLastRow() === 0) {
    rosterSheet
      .getRange('A1:B1')
      .setValues([['Volunteer Name', 'Active']]);

    rosterSheet.setFrozenRows(1);
    rosterSheet.getRange('A1:B1').setFontWeight('bold');
  }

  SpreadsheetApp.getUi().alert(
    'Setup complete. Check the Absence Log and Volunteer Roster tabs.'
  );
}


/** Names for the absence form: the same "active" rule as sign-in (anything but "No"). */
function getActiveVolunteers() {
  return roster_().map((v) => v.name);
}

/** Validate and record an absence report. */
function submitAbsence(formData) {
  if (!formData || typeof formData !== 'object') {
    throw new Error('Invalid submission.');
  }

  const name = String(formData.name || '').trim();
  const date = String(formData.date || '').trim();
  const reason = String(formData.reason || '').trim();

  if (!name) {
    throw new Error('Please select your name from the suggestions.');
  }

  if (!CONFIG.DATES.includes(date)) {
    throw new Error('Please select one of the listed class dates.');
  }

  if (!reason) {
    throw new Error('Please provide a reason for your absence.');
  }

  if (reason.length > 1000) {
    throw new Error('Please keep the reason under 1,000 characters.');
  }

  const activeNames = getActiveVolunteers();

  if (!activeNames.includes(name)) {
    throw new Error('That volunteer is not on the active roster.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(CONFIG.ABSENCE_SHEET);

    if (!sheet) {
      throw new Error(
        'Absence Log tab not found. Please check the spreadsheet setup.'
      );
    }

    // Use midday to avoid date shifts from timezone conversion.
    const absenceDate = new Date(date + 'T12:00:00');

    sheet.appendRow([
      name,
      absenceDate,
      /^[=+\-@]/.test(reason) ? "'" + reason : reason, // typed text must never run as a formula
      'New',
      new Date()
    ]);

    return { success: true };
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

// ---------- Instructor sign-in (added to the absence script) ----------
// Your link shows the absence form. The same link + ?page=signin shows instructor sign-in.
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.key !== undefined) return feed_(p.key, p.what);
  const signin = p.page === 'signin';
  const page = HtmlService.createHtmlOutputFromFile(signin ? 'SignIn' : 'Index')
    .setTitle(signin ? 'NextGen Coders Instructor Attendance' : 'NextGen Coders Absence Report')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  // The workspace app shows the sign-in page inside itself; the absence form stays unframeable.
  return signin ? page.setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL) : page;
}

const ATT = {
  ZONE: 'America/New_York',
  CLASS_END: '12:00', // signing out before this ticks "Left Early"
  RECORD: 'Attendance Record', // one column set per class date, newest at A1; safe to tick by hand
  SCHEDULE: 'Class Schedule',  // class dates to import, all in column A; with none coming up, every Saturday counts
  SCHEDULE_HEAD: 'Import Dates (mm/dd/yy, like 11/14/26)',
  TEST_DAY: '2026-12-23',      // the "TEST" block: takes sign-ins this one day and never counts as hours
  HOURS: 'Hours Log',          // one row per person per class day, written after 5 PM; the app reads this
  TOTALS: 'Service Hours',     // two columns: each instructor and their total, added up from the log
  USERS: 'App Users',          // name and app username, so hours reach the right account; only A and B are ever read
  SIGN_OUT_BY: '12:30'         // anyone still signed in is signed out at this time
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
  if (name === ATT.HOURS) {
    // The log used to live on the totals tab: keep its rows under the new name.
    const old = book_().getSheetByName(ATT.TOTALS);
    if (old && old.getRange(1, 1).getDisplayValue() === 'Date') { old.setName(ATT.HOURS); return old; }
  }
  sheet = book_().insertSheet(name, book_().getSheets().length);
  if (name === ATT.SCHEDULE) {
    sheet.getRange('A:A').setNumberFormat('@'); // plain text
    sheet.getRange(1, 1).setValue(ATT.SCHEDULE_HEAD).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  if (name === ATT.USERS) {
    sheet.getRange(1, 1, 1, 2).setValues([['Name', 'App Username']]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  if (name === ATT.HOURS) {
    ['A:A', 'D:D', 'E:E'].forEach((c) => sheet.getRange(c).setNumberFormat('@'));
    sheet.getRange(1, 1, 1, 5).setValues([['Date', 'Instructor', 'Hours', 'Time In', 'Time Out']]).setFontWeight('bold');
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

// Column A of "Class Schedule", typed as mm/dd/yy (11/14/26 or 11/14/2026). Anything else is reported back as bad.
function schedule_() {
  const sheet = book_().getSheetByName(ATT.SCHEDULE);
  const rows = sheet ? sheet.getDataRange().getDisplayValues() : [];
  const pad = (n) => ('0' + n).slice(-2);
  const dates = {}, bad = [];
  rows.slice(1).forEach((r, i) => {
    const text = String(r[0] || '').trim();
    if (!text) return;
    const m = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
    if (m) {
      const month = Number(m[1]), day = Number(m[2]), y = Number(m[3].length === 2 ? '20' + m[3] : m[3]);
      const real = new Date(Date.UTC(y, month - 1, day, 12));
      if (real.getUTCMonth() === month - 1 && real.getUTCDate() === day) return void (dates[y + '-' + pad(month) + '-' + pad(day)] = true);
    }
    bad.push('Row ' + (i + 2) + ': ' + text);
  });
  return { dates: Object.keys(dates).sort(), bad: bad };
}

// The next class dates.
function classDates_() {
  const today = now_('yyyy-MM-dd');
  const listed = schedule_().dates.filter((d) => d >= today);
  return listed.length ? listed.slice(0, 8) : upcomingSaturdays_();
}

// Lays the tab out as one date column, keeping anything already typed.
function scheduleColumn_() {
  const sheet = tab_(ATT.SCHEDULE);
  const rows = sheet.getDataRange().getDisplayValues();
  if (rows[0][0] === ATT.SCHEDULE_HEAD) return;
  const typed = [];
  rows.slice(1).forEach((r) => r.forEach((text) => { if (text) typed.push([text]); }));
  sheet.clear();
  sheet.getRange('A:A').setNumberFormat('@'); // plain text
  sheet.getRange(1, 1).setValue(ATT.SCHEDULE_HEAD).setFontWeight('bold');
  if (typed.length) sheet.getRange(2, 1, typed.length, 1).setValues(typed);
  sheet.setColumnWidth(1, 300);
  sheet.setFrozenRows(1);
}

// The record holds one set of 5 columns per class date, with the date on top and 1 empty column between sets.
const SET = 6;

// The title box shows "January 9, 2027"; everywhere else a date is "2027-01-09". Other titles are left as typed.
const title_ = (date) => date === ATT.TEST_DAY ? 'TEST' : /^\d{4}-\d{2}-\d{2}$/.test(date) ? Utilities.formatDate(new Date(date + 'T12:00:00'), ATT.ZONE, 'MMMM d, yyyy') : date;
const day_ = (title) => title === 'TEST' ? ATT.TEST_DAY : /^[A-Z][a-z]+ \d{1,2}, \d{4}$/.test(title) ? Utilities.formatDate(new Date(title + ' 12:00:00'), ATT.ZONE, 'yyyy-MM-dd') : title;

const MOVED = 'Attendance Record has moved cells: undo the inserted row or column, then try again.';

function sets_(sheet) {
  const data = sheet.getDataRange().getDisplayValues();
  const out = [];
  for (let c = 0; c < data[0].length; c += SET) {
    const date = day_(data[0][c]);
    if (!date) continue;
    if (/^(\d|TEST$)/.test(date) && (data[1] || [])[c + 4] !== HEADERS[5]) throw new Error(MOVED);
    const rows = [];
    // Names stop at the first empty row; the day's service hours box sits under it.
    for (let i = 2; i < data.length && data[i][c]; i++) {
      const r = data[i];
      rows.push(Object.assign([date, r[c], r[c + 1] === 'TRUE', r[c + 2], r[c + 3] === 'TRUE', r[c + 4]], { row: i + 1 }));
    }
    out.push({ date: date, col: c + 1, rows: rows });
  }
  return out;
}

// Puts a day in the record. A new date goes in front of the older ones, so the newest sits at A1.
function fileDay_(sheet, date, rows) {
  const sets = sets_(sheet);
  const same = sets.filter((s) => s.date === date)[0];
  let col = same && same.col;
  if (same) clearBox_(sheet, same); // the names may grow into the rows it used
  if (!same) {
    const older = sets.filter((s) => !(/^\d/.test(s.date) && s.date > date))[0];
    col = older ? older.col : sets.length * SET + 1;
    if (!older && sheet.getLastColumn() >= col) throw new Error(MOVED);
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

// Every function here can be called from the web page, so the timed ones check that a timer really called.
const fromTimer_ = (e) => !!e && ScriptApp.getProjectTriggers().some((t) => t.getUniqueId() === String(e.triggerUid));

// Runs by itself every morning (see setup) and makes tomorrow's block if it is a class day.
function fridayLog(e) {
  if (!fromTimer_(e)) return;
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const day = new Date();
    day.setDate(day.getDate() + 1);
    const tomorrow = Utilities.formatDate(day, ATT.ZONE, 'yyyy-MM-dd');
    if (classDates_().indexOf(tomorrow) >= 0) {
      block_(tomorrow);
      tallies_(tomorrow);
    }
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

// Every day just before 12:30: everyone still signed in gets signed out.
function signOutAll(e) {
  if (!fromTimer_(e)) return;
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sheet = book_().getSheetByName(ATT.RECORD);
    const here = Object.values(today_()).filter((m) => m.signedIn && !m.signedOut);
    here.forEach((m) => sheet.getRange(m.row, m.col + 4).setValue(ATT.SIGN_OUT_BY));
    if (here.length) showHours_(here[0].col);
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

// Classes run 9 to 12: the hours are time in to time out, inside those times. A blank counts as on time.
function hours_(timeIn, timeOut, anyTime) { // anyTime: the TEST block, which counts for nothing
  const minutes = (text, blank) => {
    const m = String(text).match(/^(\d{1,2}):(\d{2})\s*(?::\d{2}\s*)?([ap])?/i);
    if (!m) return blank;
    let h = Number(m[1]);
    if (m[3] ? m[3].toLowerCase() === 'p' && h < 12 : h < 7) h += 12;
    const total = h * 60 + Number(m[2]);
    return anyTime ? total : Math.max(540, Math.min(720, total));
  };
  return Math.round(Math.max(0, minutes(timeOut, 720) - minutes(timeIn, 540)) / 60 * 100) / 100;
}

// Under a closed day's names: what each person earned that day, and the total.
// Clears every row a day's hours box could have used and says where the box starts.
function clearBox_(sheet, set) {
  const top = Math.max(1, ...set.rows.map((r) => r.row)) + 2;
  const height = Math.min(set.rows.length + 2, sheet.getMaxRows() - top + 1);
  if (height > 0) sheet.getRange(top, set.col, height, 5).breakApart().clearContent().clearFormat();
  return top;
}
function showHours_(col) {
  const sheet = book_().getSheetByName(ATT.RECORD);
  hoursBox_(sheet, sets_(sheet).filter((s) => s.col === col)[0], true);
}
// During the day (live) the box lists who has signed out; at 5 PM everyone who was there.
function hoursBox_(sheet, set, live) {
  const rows = set.rows.filter((r) => r[2] && (!live || r[5])).map((r) => [r[1], hours_(r[3], r[5], set.date === ATT.TEST_DAY)]);
  const top = clearBox_(sheet, set);
  if (live && !rows.length) return;
  rows.push(['Total', Math.round(rows.reduce((t, r) => t + r[1], 0) * 100) / 100]);
  const more = top + rows.length - sheet.getMaxRows();
  if (more > 0) sheet.insertRowsAfter(sheet.getMaxRows(), more);
  sheet.getRange(top, set.col).setValue('Service Hours');
  sheet.getRange(top, set.col, 1, 5).merge().setFontWeight('bold').setHorizontalAlignment('center').setBackground('#d9ead3');
  sheet.getRange(top + 1, set.col, rows.length, 2).setValues(rows);
  sheet.getRange(top + rows.length, set.col, 1, 2).setFontWeight('bold');
}

// A two-column tally: each instructor, and their hours added up from the log by a formula.
function tally_(title, label, formula) {
  let sheet = book_().getSheetByName(title);
  if (!sheet) sheet = book_().insertSheet(title, book_().getSheets().length);
  if (sheet.getRange(1, 2).getDisplayValue() !== label) { // new, or an older layout
    sheet.clear();
    sheet.getRange(1, 1, 1, 2).setValues([['Instructor', label]]).setFontWeight('bold');
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 200);
    sheet.setColumnWidth(2, 200);
  }
  const names = sheet.getDataRange().getDisplayValues().slice(1).map((r) => r[0]);
  roster_().forEach((v) => { if (names.indexOf(v.name) < 0) names.push(v.name); });
  // The formulas are written again every time, so they recover if the log tab was deleted and made again.
  if (names.length) sheet.getRange(2, 1, names.length, 2).setValues(names.map((name, i) => [name, name ? formula(i + 2) : '']));
}

// The all-time totals tab, plus one tab for the semester this date is in.
function tallies_(date) {
  tab_(ATT.HOURS);
  const log = (col) => "'" + ATT.HOURS + "'!$" + col + '$2:$' + col;
  tally_(ATT.TOTALS, 'Total Service Hours', (row) => '=SUMIF(' + log('B') + ',$A' + row + ',' + log('C') + ')');
  const year = date.slice(0, 4), month = Number(date.slice(5, 7));
  if (month === 6 || month === 7) return; // shortcut: no summer tab until the summer classes are designed
  const spring = month <= 5;
  const from = year + (spring ? '-01-01' : '-08-01'), to = year + (spring ? '-05-31' : '-12-31');
  tally_('Hours ' + (spring ? 'Spring ' : 'Fall ') + year, 'Service Hours', (row) =>
    '=SUMPRODUCT((' + log('B') + '=$A' + row + ')*(' + log('A') + '>="' + from + '")*(' + log('A') + '<="' + to + '"),' + log('C') + ')');
}

// Every day just after 5 PM: whoever is ticked Present goes into "Hours Log". Rows already there are left alone.
function closeDay(e) {
  if (!fromTimer_(e)) return;
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const today = now_('yyyy-MM-dd');
    const record = book_().getSheetByName(ATT.RECORD);
    if (!record) return;
    users_();
    const sheet = tab_(ATT.HOURS);
    const have = {};
    sheet.getDataRange().getDisplayValues().forEach((r) => { const d = date_(r[0]); if (d) (have[d] = have[d] || {})[r[1]] = true; });
    const from = new Date(today + 'T12:00:00');
    from.setDate(from.getDate() - 14);
    const oldest = Utilities.formatDate(from, ATT.ZONE, 'yyyy-MM-dd');
    // Today, plus any day in the last two weeks with nothing in the log (Google can drop a 5 PM run).
    sets_(record)
      .filter((set) => set.date !== ATT.TEST_DAY && (set.date === today || (set.date >= oldest && set.date < today && !have[set.date])))
      .forEach((set) => {
        const rows = set.rows.filter((r) => r[2] && !(have[set.date] || {})[r[1]]).map((r) => [set.date, r[1], hours_(r[3], r[5]), r[3], r[5]]);
        if (rows.length) sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, 5).setValues(rows);
        hoursBox_(record, set);
        tallies_(set.date);
      });
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

// Run once from the editor. Safe to run again. The web page can call it too, so it only adds what is missing.
// shortcut: a timer that exists is left alone; to change its time, delete it under Triggers first.
// Adds any roster name the "App Users" tab is missing. Usernames are typed there by a person and never changed here.
function users_() {
  const sheet = tab_(ATT.USERS);
  const rows = sheet.getDataRange().getDisplayValues();
  const have = rows.map((r) => String(r[0]).trim());
  const add = roster_().filter((v) => have.indexOf(v.name) < 0).map((v) => [v.name, '']);
  if (add.length) sheet.getRange(rows.length + 1, 1, add.length, 2).setValues(add);
}

function setup() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    scheduleColumn_();
    tab_(ATT.RECORD);
    tab_(ATT.HOURS);
    users_();
    tallies_(now_('yyyy-MM-dd'));
    ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'weeklyRecord').forEach((t) => ScriptApp.deleteTrigger(t));
    const have = ScriptApp.getProjectTriggers().map((t) => t.getHandlerFunction());
    const daily = (name) => ScriptApp.newTrigger(name).timeBased().everyDays(1);
    if (have.indexOf('fridayLog') < 0) daily('fridayLog').atHour(6).inTimezone(ATT.ZONE).create();
    // Google runs these within 15 minutes of the time asked for.
    if (have.indexOf('signOutAll') < 0) daily('signOutAll').atHour(12).nearMinute(15).inTimezone(ATT.ZONE).create();
    if (have.indexOf('closeDay') < 0) daily('closeDay').atHour(17).nearMinute(15).inTimezone(ATT.ZONE).create();
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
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

// Every name with today's status. The page filters them as you type and shows the name only.
function listVolunteers() {
  const today = today_();
  return roster_().map((v) => ({ name: v.name, signedIn: !!(today[v.name] && today[v.name].signedIn), signedOut: !!(today[v.name] && today[v.name].signedOut) }));
}

// Takes back today's sign-out while class is on: clears Left Early and Time Out, so they are on site again.
function undoSignOut(name) { return record_(name, 'undo'); }
function undoSignIn(name) { return record_(name, 'undoIn'); }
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
      const day = now_('yyyy-MM-dd');
      if (day !== ATT.TEST_DAY && classDates_().indexOf(day) < 0) throw new Error('There is no class today, so sign-in is closed.');
      if (day !== ATT.TEST_DAY && now_('HH:mm') >= ATT.SIGN_OUT_BY) throw new Error('Class is over, so sign-in is closed.');
      const sheet = block_(now_('yyyy-MM-dd')).sheet;
      mine = today_()[person.name];
      sheet.getRange(mine.row, mine.col + 1).setValue(true);
      sheet.getRange(mine.row, mine.col + 2).setValue(now_('HH:mm'));
      return { message: person.name + ' is now signed in.' };
    }
    if (action === 'undo' || action === 'undoIn') {
      const out = action === 'undo';
      if (!(mine && (out ? mine.signedOut : mine.signedIn))) return { message: person.name + ' is not signed ' + (out ? 'out.' : 'in.') };
      if (!out && mine.signedOut) throw new Error('Undo the sign-out first.');
      if (now_('yyyy-MM-dd') !== ATT.TEST_DAY && now_('HH:mm') >= ATT.SIGN_OUT_BY) throw new Error('Class is over, so this can\'t be undone. Ask an admin.');
      // Clears Left Early and Time Out for a sign-out, Present and Time In for a sign-in.
      const record = tab_(ATT.RECORD), at = mine.col + (out ? 3 : 1);
      record.getRange(mine.row, at).setValue(false);
      record.getRange(mine.row, at + 1).clearContent();
      if (out) showHours_(mine.col);
      return { message: (out ? 'Sign-out' : 'Sign-in') + ' undone. ' + person.name + (out ? ' is signed in again.' : ' is not signed in.') };
    }
    if (mine.signedOut) return { message: person.name + ' is already signed out.' };
    const time = now_('HH:mm');
    const sheet = tab_(ATT.RECORD);
    sheet.getRange(mine.row, mine.col + 3).setValue(time < ATT.CLASS_END);
    sheet.getRange(mine.row, mine.col + 4).setValue(time);
    showHours_(mine.col);
    return { message: person.name + ' has been signed out.' };
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

// The workspace app reads this: <web app link>?key=YOUR-KEY. Only these fields leave the sheet.
function feed_(key, what) {
  // Set once in Apps Script: Project Settings > Script Properties > APP_KEY.
  const secret = PropertiesService.getScriptProperties().getProperty('APP_KEY');
  const ok = !!secret && key === secret;
  const json = (value) => ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
  if (ok && what === 'schedule') return json(schedule_());
  if (ok && what === 'names') return json({ names: roster_().map((v) => v.name) });
  const out = [];
  const sheet = ok && book_().getSheetByName(ATT.HOURS);
  if (sheet) {
    const people = {};
    roster_().forEach((v) => { people[v.name] = v; });
    const users = {}, list = book_().getSheetByName(ATT.USERS);
    if (list) list.getDataRange().getDisplayValues().slice(1).forEach((r) => { users[String(r[0]).trim()] = String(r[1] || '').trim(); });
    sheet.getDataRange().getDisplayValues().forEach((r) => {
      const date = date_(r[0]);
      if (!date || !r[1] || r[2] === '') return;
      const person = people[r[1]] || {};
      out.push({ date: date, name: r[1], username: users[r[1]] || '', hours: Number(r[2]), role: person.role || '', grade: person.grade || '', timeIn: r[3], signOut: r[4] });
    });
    out.sort((a, b) => b.date.localeCompare(a.date));
  }
  // An error, not an empty list, so the app can tell a wrong key from a day with no sign-ins.
  return json(ok ? out : { error: 'Wrong or unset APP_KEY' });
}
