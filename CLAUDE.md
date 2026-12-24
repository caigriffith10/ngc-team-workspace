# NextGen Coders Team Workspace

Internal training/attendance site for NextGen Coders (nonprofit teaching coding to Middle Georgia students; many volunteers are high schoolers). Contact: nextgencoderswr@gmail.com. Public site: https://www.nextgencoderswr.com. Package name: `instructor-courses`.

## Working rules (from the user)
- **Edit this folder in place.** Never create new project folders, copies or zips. The project root is the folder containing `package.json`: `C:\Users\caigr\Downloads\ngc-team-workspace\ngc-team-workspace` (the zip extracted with a doubled folder name; do not "fix" that by moving things).
- Never touch or delete `data/` (live accounts/courses/completions) or `.env.local` (AUTH_SECRET). Both are gitignored.
- The user is not deeply technical: give exact copy-paste commands, one at a time, and tell them when `npm install` is needed (only if a package is added).
- Keep `HOW-TO-RUN.txt` accurate when behavior or logins change.

## Run
`npm install` (first time), `npm run dev`, open http://localhost:3000. `scripts/setup-env.mjs` runs automatically before dev/build/start and creates `.env.local` (random AUTH_SECRET, `ADMIN_USERNAME=admin`, a random `ADMIN_INITIAL_PASSWORD`, printed once) on first run only. Never write a password or key into a tracked file: the GitHub repo is public.

## Stack
Next.js 16 (App Router, `proxy.ts`), React 19, TypeScript. No UI or DB libraries. Styles in `app/globals.css`. Path alias `@/`.

## What the app is (rebuilt Dec 2026 to the owners' list)
Priorities: training, resources, attendance, accounts. Keep it small. A mobile-friendly site/PWA only (no app stores).
- **Roles:** exactly Admin and Volunteer. A separate root account (`root: true`) controls everything, including who is an admin and their usernames and passwords. Admins who teach get hours too ("My Hours").
- **Training** (`/dashboard/instructor-courses`, `/dashboard/courses/[id]`): courses, lessons, quizzes, videos, files, approvals, redo. Category = `Course.type`.
- **Program Guides:** admin edits (PDF/Word import); everyone allowed views and downloads.
- **Schedule:** admin adds, edits and cancels class dates, or uses "Import Dates" to load column A of the sheet's "Class Schedule" tab (dates typed mm/dd/yy like 11/14/26, wrong ones are listed in the app; confirm step; replaces only upcoming days that were imported before, never past or hand-added ones; no doubles). A cancelled class counts for no hours.
- **Attendance** lives in the Google Sheet: volunteers sign in, sign out and report absences on the Google Script pages (`scripts/volunteer-signin/`, links in `lib/service.ts`). Students use their own separate form. A `git push` does not update the script.
- **Service Hours** (`/dashboard/hours`, `/api/service`): the original screen. By semester; volunteers request missing hours, add notes, export a PDF; admins approve, adjust, add custom days, set a cutoff time.
- **Accounts:** only root manages admins; admins manage volunteers (and themselves) and can read volunteer passwords (encrypted copy), never admin ones. Root's "Manage Admins" ticks names from the accounts and the sheet roster; a name with no login gets one (`lib/bulk.ts`), downloaded as a CSV; that file holds passwords and never goes in the repo.
- **Hours** are time in to time out (9 to 12). The script's timers run daily and act only on class days: it fills the sheet's "Hours Log" tab after 5 PM (the app reads it; don't delete that tab, hide it), signs everyone out by 12:30, draws the day's hours box in Attendance Record, and keeps two-column tally tabs: "Service Hours" (all-time totals) and "Hours <Spring|Fall> <year>". A row goes to the account with the username on the sheet's "App Users" tab, else to the one whose `sheetName` (Accounts page) or name matches. The app splits totals into Fall and Spring. App adjustments are not written back to the sheet.
- **Notifications:** none. The dashboard has no alert or to-do list (the owner had it removed).
- **Problems:** volunteers and admins report technical problems; admins and root mark them fixed and clear the list. Root does not report.

## Data and security
- `lib/db.ts`: `data/db.json` locally, Neon Postgres with `DATABASE_URL`. `writeDB` merges into what is stored (`lib/merge.ts`), so give list items a stable `id`. Records of removed features stay in storage, unused.
- Uploaded files are one record each (`putFile`, `/api/files`).
- Passwords are scrypt hashes (`lib/crypto.ts`); older encrypted ones are converted at the next login. Forgotten admin password: `scripts/reset-admin-password.mjs`.
- Login tries are limited (`lib/throttle.ts`). Signing out ends the account's sessions on all devices.
- Every API route does its own `guard()` / `guard(true)` check.

## Verify
`npm test`, `npx tsc --noEmit`, `npm run build`; for UI changes check light, dark and phone width.
- **Sheet hours:** with `VOLUNTEER_SHEET_URL` set, the app reads the sheet's "Hours Log" rows and makes each one that day's check-in (`lib/signouts.ts`).
