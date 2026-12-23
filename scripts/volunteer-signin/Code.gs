// NextGen Coders instructor attendance. Works like the student one: search a name, confirm Sign In or Sign Out.
// Make this its own project at script.google.com (it has its own doGet), with Index.html.
const CONFIG = {
  SPREADSHEET_ID: '1wu0FR2pkU-qHpYOVD36EpwhY4vCZIhzoLsHrVTQm-f4',
  ROSTER_SHEET: 'Volunteer Roster', // headings in row 1: Volunteer Name, Active, Role, Grade
  LOG_SHEET: 'Sign In Log',         // created for you
  ZONE: 'America/New_York',
  MAX_RESULTS: 12,
  APP_KEY: 'CHANGE-ME-to-a-long-random-phrase' // the workspace app sends this to read sign-ins
};
const LOG_HEADERS = ['Date', 'Name', 'Role', 'Grade', 'Sign In', 'Sign Out', 'Time In', 'Time Out'];

function doGet(e) {
  if (e && e.parameter.key !== undefined) return feed_(e.parameter.key);
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('NextGen Coders Instructor Attendance')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

const now_ = (format) => Utilities.formatDate(new Date(), CONFIG.ZONE, format);
const book_ = () => SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);

function roster_() {
  const sheet = book_().getSheetByName(CONFIG.ROSTER_SHEET);
  if (!sheet) throw new Error('Roster tab not found. Check ROSTER_SHEET in Code.gs.');
  const rows = sheet.getDataRange().getDisplayValues();
  const head = rows.shift().map((h) => h.trim().toLowerCase());
  const col = (name) => head.indexOf(name);
  if (col('volunteer name') < 0) throw new Error('Required column missing: Volunteer Name');
  const cell = (row, name) => (col(name) < 0 ? '' : String(row[col(name)]).trim());
  return rows
    .filter((r) => cell(r, 'volunteer name') && cell(r, 'active').toLowerCase() !== 'no')
    .map((r) => ({ name: cell(r, 'volunteer name'), role: cell(r, 'role') || 'Volunteer', grade: cell(r, 'grade') }));
}

function log_() {
  let sheet = book_().getSheetByName(CONFIG.LOG_SHEET);
  if (!sheet) {
    sheet = book_().insertSheet(CONFIG.LOG_SHEET);
    sheet.appendRow(LOG_HEADERS);
    sheet.getRange('A:D').setNumberFormat('@');
    sheet.getRange('G:H').setNumberFormat('@'); // times stay as plain text
  }
  return sheet;
}

// Today's log row for each person: { name: { row, signedOut } }
function today_(rows) {
  const today = now_('yyyy-MM-dd');
  const map = {};
  rows.forEach((r, i) => { if (i && r[0] === today) map[r[1]] = { row: i + 1, signedOut: !!r[7] }; });
  return map;
}

function searchVolunteers(query) {
  query = String(query || '').trim().toLowerCase();
  if (query.length < 2) return { volunteers: [], totalMatches: 0 };
  const today = today_(log_().getDataRange().getDisplayValues());
  const matches = roster_()
    .filter((v) => v.name.toLowerCase().indexOf(query) >= 0)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((v) => ({ name: v.name, role: v.role, signedIn: !!today[v.name], signedOut: !!(today[v.name] && today[v.name].signedOut) }));
  return { volunteers: matches.slice(0, CONFIG.MAX_RESULTS), totalMatches: matches.length };
}

function checkInVolunteer(name) { return record_(name, 'in'); }
function signOutVolunteer(name) { return record_(name, 'out'); }

function record_(name, action) {
  const person = roster_().filter((v) => v.name === name)[0];
  if (!person) throw new Error('Please select a volunteer from the search results.');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = log_();
    const mine = today_(sheet.getDataRange().getDisplayValues())[person.name];
    if (action === 'in') {
      if (mine) return { message: person.name + ' is already signed in.' };
      sheet.appendRow([now_('yyyy-MM-dd'), person.name, person.role, person.grade, true, false, now_('HH:mm'), '']);
      sheet.getRange(sheet.getLastRow(), 5, 1, 2).insertCheckboxes();
      return { message: person.name + ' is now signed in.' };
    }
    if (!mine) throw new Error(person.name + ' has not been signed in.');
    if (mine.signedOut) return { message: person.name + ' is already signed out.' };
    sheet.getRange(mine.row, 6).setValue(true);
    sheet.getRange(mine.row, 8).setValue(now_('HH:mm'));
    return { message: person.name + ' has been signed out.' };
  } finally {
    lock.releaseLock();
  }
}

// The workspace app reads this: <web app link>?key=YOUR-KEY. Only these fields leave the sheet.
function feed_(key) {
  const ok = key === CONFIG.APP_KEY && CONFIG.APP_KEY.indexOf('CHANGE-ME') !== 0;
  const out = ok ? log_().getDataRange().getDisplayValues().slice(1).map((r) => ({
    date: r[0], name: r[1], role: r[2], grade: r[3], timeIn: r[6], signOut: r[7]
  })).reverse() : [];
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
