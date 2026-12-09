// Shared by the browser and the server. No Node imports here.

export const BUILT_IN_ROLES = ["Admin", "In Training", "Volunteer", "Officer", "Senior Lead"] as const
/** A role is just its name: the built-in ones above, or a custom role an admin made. */
export type Role = string

/** Things a role can be allowed to do. Admins can always do all of them. */
export const PERMISSIONS = [
  { id: "editGuides", label: "Write and edit Program Guides", hint: "Create, edit and delete guides, and see every guide." },
  { id: "viewAttendance", label: "See Instructor Attendance", hint: "Open the instructor attendance sheet and see everyone's accounts." },
  { id: "manageAttendance", label: "Manage attendance", hint: "Add or remove days people were present or absent, and answer attendance change requests. Takes effect right away." },
  { id: "manageHours", label: "Propose service hour changes", hint: "Change or review service hours. Every change goes to an admin for approval before volunteers see it." },
] as const
export type Permission = (typeof PERMISSIONS)[number]["id"]

/** A role an admin made, with the permissions paired to it. */
export type RoleDef = { id: string; name: string; permissions: Permission[] }

/** Permissions of the built-in roles. Admin gets everything; the others get nothing extra. */
const BUILT_IN_PERMISSIONS: Record<string, Permission[]> = { "Senior Lead": ["editGuides", "viewAttendance", "manageAttendance", "manageHours"] }
export const permissionsOfBuiltIn = (role: string): Permission[] =>
  role === "Admin" ? PERMISSIONS.map((p) => p.id) : BUILT_IN_PERMISSIONS[role] ?? []

export function permissionsOf(role: string, custom: RoleDef[]): Permission[] {
  if ((BUILT_IN_ROLES as readonly string[]).includes(role)) return permissionsOfBuiltIn(role)
  return custom.find((r) => r.name === role)?.permissions ?? []
}

/** Every role name a course or guide can be aimed at (admins don't take courses). */
export const assignableRoles = (custom: RoleDef[]): string[] => [...BUILT_IN_ROLES.filter((r) => r !== "Admin"), ...custom.map((r) => r.name)]

/** Can this person open this guide? Empty roles and assignedTo means everyone. */
export function canSeeGuide(g: { roles: string[]; assignedTo: string[] }, user: { id: string; role: string }, canEdit: boolean): boolean {
  if (canEdit) return true
  if (g.roles.length === 0 && g.assignedTo.length === 0) return true
  return g.roles.includes(user.role) || g.assignedTo.includes(user.id)
}

/** The only things NextGen teaches. */
export const PROGRAMS = [
  { id: "python", name: "Python", url: "https://cs50.dev" },
  { id: "javascript", name: "JavaScript", url: "" },
  { id: "csp", name: "CSP (Code.org)", url: "https://code.org" },
  { id: "scratch", name: "Scratch", url: "https://scratch.mit.edu" },
] as const
export type ProgramId = (typeof PROGRAMS)[number]["id"]
export const programName = (id: string) => PROGRAMS.find((p) => p.id === id)?.name ?? ""
export const isProgramId = (v: unknown): v is ProgramId => PROGRAMS.some((p) => p.id === v)

export type Account = {
  id: string
  name: string
  username: string
  email: string
  role: Role
  password: string // encrypted at rest, see lib/crypto.ts (admins can view it)
  /** This person's saved light/dark choice. Missing = match the device (light or dark, following it live). */
  theme?: "light" | "dark"
  /** The role this person last saw the "your role" welcome for. When it differs from `role` (new account, or moved to another role) the welcome shows again on their next visit. */
  seenRole?: string
  /** Account lockdown (admin accounts): while true nothing works until the recovery code is entered. */
  locked?: boolean
  /** Bumped when an admin changes this account's password; sessions made before that stop working. */
  sv?: number
  createdAt: string
}

/** What the browser is allowed to see about an account. */
export type PublicAccount = Omit<Account, "password">
/** The signed-in person: their account plus what their role lets them do. */
export type Me = PublicAccount & { permissions: Permission[] }

/** correct holds the index (or indexes, when multi is true) of the right answer(s). */
export type Question = { id: string; question: string; options: string[]; correct: number[]; multi: boolean }

export type Block =
  | { id: string; type: "text"; html: string }
  | { id: string; type: "image"; src: string; alt: string; caption: string }
  | { id: string; type: "video"; url: string }
  | { id: string; type: "file"; name: string; mime: string; size: number; data: string } // a document for learners to download
  | { id: string; type: "quiz"; title: string; questions: Question[]; passPercent?: number } // passPercent: this quiz's pass mark (default PASS_PERCENT)
  | { id: string; type: "upload"; prompt: string } // learner must upload a file
  | { id: string; type: "response"; prompt: string } // learner must write an answer

export type CoursePage = { id: string; title: string; blocks: Block[] }

export type Course = {
  id: string
  title: string
  type: string
  program: ProgramId | "" // "" = all programs
  description: string
  estMinutes: number | null // how long the course takes to finish (shown to learners; set by the admin)
  minMinutes: number | null // minimum time spent before a learner may submit
  published: boolean
  roles: Role[] // required for these roles
  assignedTo: string[] // required for these individual accounts
  pages: CoursePage[]
  createdAt: string
  updatedAt: string
}

export type SubmittedFile = { blockId: string; name: string; mime: string; size: number; data: string }

export type Completion = {
  id: string
  userId: string
  courseId: string
  completedAt: string
  score: number
  total: number
  passed: boolean
  timeSpentSec: number
  answers: Record<string, number[]>
  responses: Record<string, string>
  files: SubmittedFile[]
  /** A passed attempt counts as "awaiting confirmation" until an admin confirms it. */
  confirmedAt: string | null
  confirmedBy: string | null
  /** An admin denied a passed attempt: it does not count, and the learner is asked to redo the course. */
  deniedAt: string | null
  deniedBy: string | null
  denyNote: string
}

/** The lightweight version sent in lists (no answers, text or file contents). */
export type CompletionSummary = Pick<Completion, "id" | "userId" | "courseId" | "completedAt" | "score" | "total" | "passed" | "timeSpentSec" | "confirmedAt" | "deniedAt"> & {
  fileCount: number
  responseCount: number
}

/** A plain "please redo this course" flag from an admin. No penalty: nothing is removed or blocked. */
export type Redo = { userId: string; courseId: string; note: string; createdAt: string }

/** A day on the schedule. Admins build the schedule (by hand or by importing from Claude). */
export type ScheduleDay = {
  id: string
  date: string // YYYY-MM-DD
  title: string
  startTime: string // "HH:MM" 24h, or ""
  endTime: string
  location: string
  notes: string
}


export type GuideFile = { id: string; name: string; mime: string; size: number; data: string }

export type Guide = {
  id: string
  title: string
  program: ProgramId | ""
  summary: string
  html: string
  files: GuideFile[]
  /** Who can see it. Both empty = everyone. Admins and Senior Leads always see every guide. */
  roles: Role[]
  assignedTo: string[]
  authorId: string
  authorName: string
  createdAt: string
  updatedAt: string
}

/** Files learners and admins may upload. Anything else (html, svg, scripts) is refused. */
export const ALLOWED_MIMES: Record<string, string> = {
  "application/pdf": "PDF",
  "image/png": "PNG",
  "image/jpeg": "JPG",
  "image/webp": "WEBP",
  "image/gif": "GIF",
  "text/plain": "Text",
  "text/csv": "CSV",
  "application/msword": "Word",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word",
  "application/vnd.ms-powerpoint": "PowerPoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PowerPoint",
  "application/vnd.ms-excel": "Excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel",
  "application/zip": "ZIP",
}
export const MAX_FILE_BYTES = 3_000_000
export const FILE_ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.csv,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip"

// ---------- Notifications ----------
/** One line in a person's notifications: something changed on their account, hours or attendance. Never says who made the change. */
export type Notice = { id: string; userId: string; at: string; text: string; read: boolean; kind?: "update" | "message" | "sheet" /* message = something the admin wrote, shown under Other; sheet = the admin's one "spreadsheet problem" notice */ }

// ---------- Reports (problems and concerns) ----------
export const REPORT_KINDS = [
  { id: "app", label: "App issue" },
  { id: "student", label: "Student issue" },
  { id: "instructor", label: "Instructor concern" },
  { id: "other", label: "Other" },
] as const
export type ReportKind = (typeof REPORT_KINDS)[number]["id"]
export const reportKindLabel = (k: string) => REPORT_KINDS.find((x) => x.id === k)?.label ?? "Other"
export type ReportFile = { id: string; name: string; mime: string; size: number; data: string }
export const REPORT_STATUSES = ["new", "important", "dismissed"] as const
export type ReportStatus = (typeof REPORT_STATUSES)[number]
/** A problem or concern someone sent in. Only admins can ever read these; the sender gets no copy and no way to look it up. */
export type Report = {
  id: string; kind: ReportKind; createdAt: string
  reporterId: string; reporterName: string; reporterUsername: string; reporterRole: string; reporterEmail: string
  urgency: "normal" | "urgent"
  summary: string; incidentDate: string; incidentTime: string /* "HH:MM", Georgia time */; where: string; involved: string; description: string; witnesses: string; actionsTaken: string
  /** App issues only: the device/browser, and how often it happens. */
  device: string; frequency: string
  /** Instructor concerns and Other: the sender confirmed it is about NextGen Coders and not an outside matter. */
  ngcRelated: boolean
  files: ReportFile[]
  /** "new" = nobody has looked yet (counts in the bell bubble); an admin then moves it to "important" or "dismissed". */
  status: ReportStatus; statusAt: string | null; statusByName: string
}
/** The list version (no file contents). Files are fetched one at a time. */
export type ReportSummary = Omit<Report, "files"> & { files: Omit<ReportFile, "data">[] }
export const REPORT_FREQUENCIES = ["Every time", "Sometimes", "Only once", "Not sure", "Other"] as const
export const MAX_REPORT_FILES = 5
export const MAX_REPORT_BYTES = 3_000_000 // all attachments together (must stay under the ~4.5 MB request limit once encoded)

// ---------- Service hours & attendance tracker ----------
export type AttStatus = "present" | "absent"

/** One sign-in/sign-out row read from the spreadsheet. userId is null when no account matches the name/email. */
export type SheetSession = { key: string; userId: string | null; name: string; date: string; signIn: string; signOut: string }
/** One attendance mark read from the spreadsheet. */
export type SheetAtt = { userId: string | null; name: string; date: string; status: AttStatus }

/** Admin-made change to someone's hours (+ adds, - subtracts). Spreadsheet rows are never edited. */
export type HoursEntry = {
  id: string; userId: string; date: string; minutes: number; note: string; byName: string; createdAt: string
  /** Shown to the volunteer as "Admin Description". Set on custom days. */
  adminDesc?: string
  /** True when it came from "Add custom day" (hours given to everyone / some roles / some people for a reason). */
  customDay?: boolean
}
export type RequestStatus = "pending" | "approved" | "denied"
/** "I forgot to sign in" request. Counts toward hours only once approved (approvedMinutes may differ from what was asked). */
export type HoursRequest = {
  id: string; userId: string; date: string; startTime: string; endTime: string; minutes: number; desc: string
  status: RequestStatus; approvedMinutes: number | null; adminNote: string; createdAt: string; decidedAt: string | null; decidedByName: string
}
/** Admin override of one spreadsheet session: set its minutes, or void it. */
export type SessionOverride = { minutes: number | null; void: boolean; byName: string; at: string }
/** Admin decision for one person on one day. "none" removes the day from their record. */
export type AttOverride = { userId: string; date: string; status: AttStatus | "none"; byName: string; at: string }
export type AttRequest = {
  id: string; userId: string; date: string; wanted: "present" | "absent"; reason: string
  status: RequestStatus; adminNote: string; createdAt: string; decidedAt: string | null; decidedByName: string
}
/** A Senior Lead hours edit request: a service-hour change a Senior Lead (manageHours) wants made. Nothing happens until an admin approves it. */
export type HoursProposal = {
  id: string; action: string; payload: Record<string, unknown>; summary: string
  userId: string | null; userName: string // the volunteer being edited (null / "" for a cutoff, which affects everyone)
  reason: string // why the Senior Lead wants it
  details: { label: string; value: string }[] // what is being changed, written when it was sent so it stays readable
  proposedBy: string; proposedByName: string; createdAt: string
  /** The Senior Lead cleared it from their own list. The admin still has it until the admin clears it. */
  leadCleared?: boolean
  status: RequestStatus; adminNote: string; decidedAt: string | null; decidedByName: string
}
/** Admin-chosen alert: tell me when someone finishes a semester with attendance below a percent. */
export type AttSettings = { alertEnabled: boolean; alertBelow: number }
/** Someone whose attendance for a finished semester was below the chosen percent. Only made at the end of the semester. */
export type AttAlert = { id: string; userId: string; semesterKey: string; semesterLabel: string; percent: number; below: number; at: string; dismissed: boolean }
export type ServiceData = {
  sheetUrl: string // the link the admin pasted in Settings
  cutoffTime: string // "HH:MM", or "" for none: one standing time that cuts off everyone's hours every day until an admin changes it (not a per-day history)
  entries: HoursEntry[]
  requests: HoursRequest[]
  notes: Record<string, string> // session key -> the volunteer's description of duties
  overrides: Record<string, SessionOverride>
  attOverrides: AttOverride[]
  attRequests: AttRequest[]
  proposals: HoursProposal[]
  attSettings: AttSettings
  attAlerts: AttAlert[]
  /** Semesters already checked for low attendance (so each is checked once). */
  attChecked: string[]
}
export const emptyService = (): ServiceData => ({ sheetUrl: "", cutoffTime: "", entries: [], requests: [], notes: {}, overrides: {}, attOverrides: [], attRequests: [], proposals: [], attSettings: { alertEnabled: false, alertBelow: 75 }, attAlerts: [], attChecked: [] })

export const PASS_PERCENT = 80
export const uid = () => Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6)
