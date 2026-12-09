// Shared by the browser and the server. No Node imports here.
// What each role is for, what it can do, and what it can't. Shown in the "your role" welcome and the info button.
import { PERMISSIONS, Permission } from "./types"

export type RoleInfo = { role: string; duties: string[]; powers: string[]; limits: string[]; intro?: string; warning?: string; powersTitle?: string; limitsTitle?: string }

/** Everyone who isn't an admin can do these. */
const BASE_POWERS = [
  "See the class schedule and Program Guides you are allowed to see",
  "Take your assigned courses and quizzes",
  "See your own service hours and attendance, and add a description of your duties to a session",
  "Request missing service hours, or a change to your attendance, for a Senior Lead or admin to review",
]
const BASE_LIMITS = [
  "You can only see your own hours and attendance, not anyone else's",
  "You can't change hours or attendance records. Requests are reviewed by a Senior Lead or admin",
  "You can't manage accounts, roles, courses or settings. Those are admin tools",
]

const DUTIES: Record<string, string[]> = {
  "In Training": [
    "Learn the program: finish your assigned courses and quizzes",
    "Shadow classes and help where you are asked",
    "Ask questions. Nobody expects you to know everything yet",
  ],
  Volunteer: [
    "Be there to help students in class",
    "Teach occasionally",
    "Support the lead instructor",
  ],
  Officer: [
    "Support the lead instructor",
    "Teach more often than a volunteer",
    "Move into consistent, regular work with NextGen Coders",
  ],
  "Senior Lead": [
    "Hold a leadership position",
    "Manage the buildings and the classes in them",
    "Support the upper leadership however you can",
  ],
  Admin: [
    "Run the whole workspace and keep it in good order",
    "Review requests and have the final say on hours, attendance and reports",
  ],
}

/** What each permission lets a role do, and what it doesn't (the caveat is shown when the role has it). */
const PERMISSION_TEXT: Record<Permission, { power: string; lacks: string; caveat?: string }> = {
  editGuides: { power: "Write, edit and delete Program Guides, and see every guide", lacks: "You can't write or edit Program Guides" },
  viewAttendance: { power: "Open Instructor Attendance and see every instructor's attendance", lacks: "You can't see other instructors' attendance" },
  manageAttendance: {
    power: "Add or remove days people were present or absent, and answer their attendance change requests. It takes effect right away",
    lacks: "You can't change anyone's attendance",
    caveat: "You can't change your own attendance. Only an admin can",
  },
  manageHours: {
    power: "Approve or deny volunteers' missing-hours requests right away, and send hour edits (add or subtract hours, custom days, session changes, cutoff times) to an admin",
    lacks: "You can't edit anyone's service hours",
    caveat: "Service hour edits (adding or subtracting hours, custom days, changing or removing a session, cutoff times, reopening a request) don't count until an admin approves them. Each needs a written reason, and you can cancel one while it is still waiting. You can't review your own requests",
  },
}

export function roleInfo(role: string, permissions: Permission[]): RoleInfo {
  if (role === "Admin") {
    return {
      role,
      intro: "The admin account is basically the root account of this app. It controls everything.",
      warning: "Never share this login with anyone unless you fully trust them. Several trusted people use the admin account, and anyone signed in with it has complete control: every account and password, every record, every report. If you think the login has leaked, open Account lockdown at the bottom of Settings with the recovery code, then look into changing the admin password on the Accounts page. Consult the app developer for the recovery code.",
      duties: DUTIES.Admin,
      powers: [
        "Control everything in the app: accounts, roles and what they can do, courses, guides, the schedule and settings",
        "See every volunteer's hours, attendance and submitted reports (reports can be read but not submitted from this account)",
        "Have the final say: approve, change or deny any request and any Senior Lead hours edit, and override what the spreadsheet says",
        "Connect the attendance spreadsheet in Settings",
        "See usernames and passwords on the Accounts page. Opening an admin account to edit it needs the recovery code",
        "Lock down the admin account from the bottom of Settings (needs the recovery code) if the login may have leaked",
      ],
      limits: [], // admins have no limits section
    }
  }
  const has = (p: Permission) => permissions.includes(p)
  // Volunteers and Officers get no Limits box: their page is just duties and what they can do.
  const noLimits = role === "Volunteer" || role === "Officer"
  const powers = [...BASE_POWERS, ...PERMISSIONS.filter((p) => has(p.id)).map((p) => PERMISSION_TEXT[p.id].power)]
  const limits = [
    ...BASE_LIMITS.filter((l) => !(l.startsWith("You can only see") && (has("manageAttendance") || has("manageHours") || has("viewAttendance"))) && !(l.startsWith("You can't change hours") && (has("manageAttendance") || has("manageHours")))),
    ...PERMISSIONS.filter((p) => has(p.id) && PERMISSION_TEXT[p.id].caveat).map((p) => PERMISSION_TEXT[p.id].caveat as string),
    // "You can't change hours or attendance records" already covers these two for someone who has neither.
    ...PERMISSIONS.filter((p) => !has(p.id) && !(["manageAttendance", "manageHours"].includes(p.id) && !has("manageAttendance") && !has("manageHours"))).map((p) => PERMISSION_TEXT[p.id].lacks),
  ]
  if (has("viewAttendance") || has("manageAttendance") || has("manageHours")) limits.unshift("You can't manage accounts, roles, courses or settings. Those are admin tools")
  if (role === "Senior Lead") {
    return {
      role,
      intro: "Senior Leads have all the default Officer controls, plus the extra controls below. Everything you do is monitored, and some changes need an admin's approval.",
      duties: DUTIES[role],
      powersTitle: "Your controls",
      powers: ["All default Officer controls: everything an Officer can do", ...PERMISSIONS.filter((p) => has(p.id)).map((p) => PERMISSION_TEXT[p.id].power)],
      limitsTitle: "Monitoring and approval",
      limits: [
        "Your changes are recorded under your name, and admins can review, override or revert them",
        ...PERMISSIONS.filter((p) => has(p.id) && PERMISSION_TEXT[p.id].caveat).map((p) => PERMISSION_TEXT[p.id].caveat as string),
        "You can't manage accounts, roles, courses or settings. Those are admin tools",
        ...PERMISSIONS.filter((p) => !has(p.id)).map((p) => PERMISSION_TEXT[p.id].lacks), // only if an admin ever takes a power away
      ],
    }
  }
  return {
    role,
    duties: DUTIES[role] ?? ["This is a role your admins set up. Ask an admin or the lead instructor what is expected of you"],
    powers,
    limits: noLimits ? [] : [...new Set(limits)],
  }
}
