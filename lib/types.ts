// Shared by the browser and the server. No Node imports here.

export type Role = "Admin" | "Volunteer"
/** What a course or guide can be aimed at (admins don't take courses). */
export const ASSIGNABLE_ROLES: string[] = ["Volunteer"]
export const CATEGORIES = ["Coding & teaching", "Safety & organization"]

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
  password: string // one-way hash, see lib/crypto.ts
  secret?: string // volunteers only: encrypted copy an admin can read back
  /** The one admin who can also make or remove admins and change them. */
  root?: boolean
  /** This person's name on the sign-in sheet, when it differs from their account name. */
  sheetName?: string
  /** This person's saved light/dark choice. Missing = match the device (light or dark, following it live). */
  theme?: "light" | "dark"
  /** Bumped when an admin changes this account's password; sessions made before that stop working. */
  sv?: number
  createdAt: string
}

/** What the browser is allowed to see about an account. */
export type PublicAccount = Omit<Account, "password" | "secret">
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
  roles: string[] // required for these roles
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

/** A day on the schedule. Admins build the schedule. */
export type ScheduleDay = {
  id: string
  date: string // YYYY-MM-DD
  title: string
  startTime: string // "HH:MM" 24h, or ""
  endTime: string
  location: string
  notes: string
  cancelled?: boolean
  fromSheet?: boolean // added by "Import Dates"; the next import may remove it
}


export type GuideFile = { id: string; name: string; mime: string; size: number; data: string }

export type Guide = {
  id: string
  title: string
  program: ProgramId | ""
  summary: string
  html: string
  files: GuideFile[]
  /** Who can see it. Both empty = everyone. Admins always see every guide. */
  roles: string[]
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

// ---------- Technical problem reports ----------
export type Problem = { id: string; at: string; userId: string; name: string; text: string; done: boolean }

// ---------- Attendance & service hours ----------
export type Checkin = { id: string; userId: string; date: string; minutes: number; byName: string; at: string; signOut?: string /* "HH:MM", when they signed out on the volunteer form */; name?: string /* kept when the account is deleted */; removed?: boolean /* unticked by the admin */; timeIn?: string; from?: string /* the sheet name (as a key) these hours were read from */ }
export type Absence = { id: string; userId: string; date: string; reason: string; status: "pending" | "approved" | "denied"; createdAt: string }
/** Admin-made change to someone's hours (+ adds, - subtracts). */
export type HoursEntry = { id: string; userId: string; date: string; minutes: number; note: string; byName: string; createdAt: string; name?: string; adminDesc?: string /* shown to the volunteer */; customDay?: boolean }
/** "I forgot to sign in": counts toward hours only once an admin approves it (approvedMinutes may differ from what was asked). */
export type HoursRequest = { id: string; userId: string; date: string; startTime: string; endTime: string; minutes: number; desc: string; status: RequestStatus; approvedMinutes: number | null; adminNote: string; createdAt: string; decidedAt: string | null; decidedByName: string }
export type RequestStatus = "pending" | "approved" | "denied"
/** Admin change to one class day from the sheet: set its minutes, or remove it. */
export type SessionOverride = { minutes: number | null; void: boolean; byName: string; at: string }
/** One volunteer's class day, as the Service Hours screen shows it. */
export type SheetSession = { key: string; userId: string; name: string; date: string; signIn: string; signOut: string; minutes: number }
export type ServiceData = { checkins: Checkin[]; absences: Absence[]; entries: HoursEntry[]; requests: HoursRequest[]; notes: Record<string, string>; overrides: Record<string, SessionOverride>; cutoffTime: string }
export const emptyService = (): ServiceData => ({ checkins: [], absences: [], entries: [], requests: [], notes: {}, overrides: {}, cutoffTime: "" })

/** An uploaded file stored on its own (not inside the course, guide or submission that uses it). */
export const FILE_REF = /^file:[0-9a-f-]{36}$/

export const PASS_PERCENT = 80
export const uid = () => Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6)
