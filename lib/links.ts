export const SHEET_HOSTS = ["google.com", "www.google.com", "docs.google.com", "sheets.google.com"]

export const isHttps = (u: string) => { try { return new URL(u).protocol === "https:" } catch { return false } }
/** The spreadsheet link is fetched by the server, so only Google hosts are allowed. */
export const isSheetUrl = (u: string) => { try { const x = new URL(u); return x.protocol === "https:" && SHEET_HOSTS.includes(x.hostname) } catch { return false } }

/** Hosts the service-hours/attendance link may point at: a Google Sheet, or a Google Apps Script web app. */
export const SERVICE_HOSTS = [...SHEET_HOSTS, "script.google.com", "script.googleusercontent.com"]
export const isServiceUrl = (u: string) => { try { const x = new URL(u); return x.protocol === "https:" && SERVICE_HOSTS.includes(x.hostname) } catch { return false } }

/** A normal Google Sheets link becomes its CSV download link. Other links (Apps Script, direct CSV) are used as they are. */
export function toCsvUrl(url: string): string {
  const m = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)/.exec(url)
  if (!m) return url
  const gid = /[#&?]gid=(\d+)/.exec(url)?.[1]
  return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${gid ? `&gid=${gid}` : ""}`
}
