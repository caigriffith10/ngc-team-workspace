# NextGen Coders Team Workspace

Internal training/attendance site for NextGen Coders (nonprofit teaching coding to Middle Georgia students; many volunteers are high schoolers). Contact: nextgencoderswr@gmail.com. Public site: https://www.nextgencoderswr.com. Package name: `instructor-courses`.

## Working rules (from the user)
- **Edit this folder in place.** Never create new project folders, copies or zips. The project root is the folder containing `package.json`: `C:\Users\caigr\Downloads\ngc-team-workspace\ngc-team-workspace` (the zip extracted with a doubled folder name; do not "fix" that by moving things).
- Never touch or delete `data/` (live accounts/courses/completions) or `.env.local` (AUTH_SECRET). Both are gitignored.
- The user is not deeply technical: give exact copy-paste commands, one at a time, and tell them when `npm install` is needed (only if a package is added).
- Keep `HOW-TO-RUN.txt` accurate when behavior or logins change.

## Run
`npm install` (first time), `npm run dev`, open http://localhost:3000. `scripts/setup-env.mjs` runs automatically before dev/build/start and creates `.env.local` (random AUTH_SECRET, `ADMIN_USERNAME=admin`, `ADMIN_INITIAL_PASSWORD=nextgencodersadmin`) on first run only.

## Stack
Next.js 16 (App Router, `proxy.ts`), React 19, TypeScript. No UI or DB libraries. Styles in `app/globals.css`. Path alias `@/`.

## What the app is (rebuilt Dec 2026 to the owners' list)
Priorities: training, resources, compliance, attendance, accounts. Keep it small. A mobile-friendly site/PWA only (no app stores).
- **Roles:** exactly Admin (one account) and Volunteer.
- **Training** (`/dashboard/instructor-courses`, `/dashboard/courses/[id]`): courses, lessons, quizzes, videos, files, approvals, redo. Category = `Course.type`.
- **Program Guides:** admin edits (PDF/Word import); everyone allowed views and downloads.
- **Schedule:** admin adds, edits and cancels class dates. A cancelled class counts for no hours.
- **Attendance** (`/dashboard/attendance`): admin checks volunteers in (3 hours each, `SESSION_MINUTES`); volunteers send absences ahead; admin approves or denies.
- **Service Hours** (`/dashboard/hours`): by semester (`lib/service.ts`), admin adjustments, CSV export.
- **Compliance** (`lib/compliance.ts`): background check and Protecting Minors, completion date + verified, valid one year. No documents stored.
- **Notifications:** none stored. The dashboard's "Needs your attention" lists only things to act on.
- **Problems:** volunteers report technical problems; admin marks them fixed.

## Data and security
- `lib/db.ts`: `data/db.json` locally, Neon Postgres with `DATABASE_URL`. `writeDB` merges into what is stored (`lib/merge.ts`), so give list items a stable `id`. Records of removed features stay in storage, unused.
- Uploaded files are one record each (`putFile`, `/api/files`).
- Passwords are scrypt hashes (`lib/crypto.ts`); older encrypted ones are converted at the next login. Forgotten admin password: `scripts/reset-admin-password.mjs`.
- Login tries are limited (`lib/throttle.ts`). Signing out ends the account's sessions on all devices.
- Every API route does its own `guard()` / `guard(true)` check.

## Verify
`npm test`, `npx tsc --noEmit`, `npm run build`; for UI changes check light, dark and phone width.
- **Early sign-out:** volunteers sign in and out on their own Google Script form (`scripts/volunteer-signin/`). With `VOLUNTEER_SHEET_URL` set, a sign-out before noon cuts that day's check-in to the time after 9 AM (`lib/signouts.ts`), matched by full name.
