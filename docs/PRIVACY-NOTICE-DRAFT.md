# DRAFT — Privacy notice for the NextGen Coders Team Workspace

> **Status: DRAFT for review. Not published, not linked from the site, not legal advice.**
> It describes only what the code actually does. Everything in **[CONFIRM: …]** is a business fact or a legal question the organization must answer (ideally with a lawyer or the board) before this is shown to anyone. Do not publish it with the placeholders left in.

## Who runs this site
NextGen Coders **[CONFIRM: legal name of the organization, e.g. the nonprofit's registered name]**, contact: nextgencoderswr@gmail.com. Public website: https://www.nextgencoderswr.com

## Who it is for
The workspace is for NextGen Coders volunteers and instructors. Accounts are created by an admin; people cannot sign up on their own. Many volunteers are high school students. **[CONFIRM: minimum volunteer age, and whether parent/guardian permission is collected for volunteers under 18 and where that record is kept.]**

## What we store about you
| Information | Why | Who can see it |
|---|---|---|
| Name, username, role | To sign you in and show you the right pages | Admins; your name may appear to admins in lists |
| Email address (optional) | Contact | Admins |
| Password | To sign you in. Volunteer passwords are stored encrypted and **admins can read them** to help people who are locked out. Admin passwords cannot be read by anyone | Admins (volunteer passwords only) |
| Course activity: quiz answers and scores, written answers, files you upload, time spent, whether an admin confirmed it | To track training | You (your own summary) and admins |
| "Redo" requests from an admin | To ask you to repeat a course | You and admins |
| Class sign-in and sign-out times, absences and reasons, service hours | Attendance. Sign-ins are read from a Google Sheet and matched by name | You (your own) and admins. The sign-in form also shows who is signed in or out to anyone who has its link |
| Technical problem reports you send | To fix the site | Admins |

We do **not** use advertising, analytics or tracking tools, and we do not sell information. **[CONFIRM: this is still true when this notice is published.]**

## Cookies
One cookie, `ngc_session`, keeps you signed in for up to 8 hours, or up to 90 days if you tick "Remember me". It is needed for the site to work, so there is no cookie banner. Dark mode, and your username if you tick "Remember me", are kept in your browser's local storage on your own device.

## Other services that handle information
- **Vercel** — hosts the website. **[CONFIRM when deployed]**
- **Neon** — stores the database (everything in the table above). **[CONFIRM when deployed]**
- **Google** — the absence form, the instructor sign-in form and the attendance spreadsheet are Google services run by the organization; what you enter there is handled under Google's terms and the organization's own settings. **[CONFIRM: who can access that form's responses and that spreadsheet.]**
- **YouTube (privacy-enhanced mode)** — some courses embed videos. Playing one loads content from YouTube.

## How long we keep it
**[CONFIRM: retention rule, e.g. "accounts and training records are deleted X months after someone stops volunteering".]** Until a rule is chosen, records stay until an admin deletes the account.

## Your choices
Ask an admin (nextgencoderswr@gmail.com) to correct or delete your account. Deleting an account removes the person's course activity, uploads and redo flags from the workspace. **[CONFIRM: who handles requests, how fast, and any records that must be kept; confirm which privacy laws apply (state law, and rules about under-18 volunteers).]**

## Changes
**[CONFIRM: date of last update and how changes will be announced.]**

---
### Notes for the reviewer (delete before publishing)
- Facts above come from the code: `lib/types.ts` (what is stored), `lib/crypto.ts` (password handling), `scripts/volunteer-signin` (Google Sheet), `lib/auth.ts` (the one cookie), `lib/video.ts` (YouTube privacy mode).
- Admins can read volunteer passwords, so tell volunteers not to reuse one from another site.
- The instructor sign-in and absence links work for anyone who has them; the board should know this.
- If the site will ever collect information from the students NextGen teaches (not just volunteers), a different and stricter set of children's-privacy rules may apply. The app does not do that today.
