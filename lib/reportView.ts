// Shared by the admin Reports page and the "save as PDF / photo" export. No Node imports here.
import { fmtTime } from "./service"
import { ReportSummary } from "./types"

const ET = "America/New_York" // incident times are entered in Georgia time, so submission times are shown in it too

export const dayLabel = (d: string) => new Date(d + "T12:00:00").toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" })
export const submittedDate = (iso: string) => new Date(iso).toLocaleDateString([], { timeZone: ET, weekday: "short", month: "short", day: "numeric", year: "numeric" })
export const submittedTime = (iso: string) => new Date(iso).toLocaleTimeString([], { timeZone: ET, hour: "numeric", minute: "2-digit" }) + " ET"
export const whenLabel = (iso: string) => new Date(iso).toLocaleString([], { timeZone: ET, month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })

/** Everything the sender wrote, as label/value rows (empty ones left out). The description is shown separately. */
export function reportFacts(r: ReportSummary): { label: string; value: string }[] {
  return [
    { label: "Sent by", value: `${r.reporterName} (${r.reporterRole})` },
    { label: "Username", value: r.reporterUsername },
    { label: "Email", value: r.reporterEmail },
    { label: "Date it happened", value: dayLabel(r.incidentDate) },
    { label: "Time it happened", value: r.incidentTime ? `${fmtTime(r.incidentTime)} ET` : "" },
    { label: "Date submitted", value: submittedDate(r.createdAt) },
    { label: "Time submitted", value: submittedTime(r.createdAt) },
    { label: r.kind === "app" ? "Page or feature" : "Where", value: r.where },
    { label: r.kind === "student" ? "Student(s) involved" : r.kind === "instructor" ? "Instructor(s) concerned" : "Involved", value: r.involved },
    { label: "NextGen Coders related", value: r.ngcRelated ? "Yes, confirmed by the sender (not an outside concern)" : "" },
    { label: "Device and browser", value: r.device },
    { label: "How often it happens", value: r.frequency },
    { label: "Other witnesses", value: r.witnesses },
    { label: "Already done about it", value: r.actionsTaken },
  ].filter((f) => f.value)
}
