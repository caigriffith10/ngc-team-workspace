// Shared by the browser and the server. No Node imports here.

const ALLOWED_TAGS = new Set(["p", "br", "b", "strong", "i", "em", "u", "s", "h2", "h3", "ul", "ol", "li", "blockquote", "code", "pre", "a", "hr"])

/** For search boxes: without < and > no script tag can be typed or pasted. */
export const cleanSearch = (s: string) => s.replace(/[<>]/g, "")
const escapeText = (s: string) => s.replace(/</g, "&lt;").replace(/>/g, "&gt;")
export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

/**
 * Keeps only a small set of harmless formatting tags and drops every attribute
 * (except a safe https/mailto link on <a>). Used on the server before saving
 * and again in the browser before showing, so pasted or imported text can't run code.
 */
export function sanitizeHtml(input: string, max = 60000): string {
  // Drop whole <style>/<script> blocks first, so pasted Word/web content doesn't leave its CSS showing as text.
  const src = String(input ?? "").slice(0, max).replace(/<(script|style|head|title)\b[\s\S]*?<\/\1\s*>/gi, "")
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g
  let out = ""
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(src))) {
    out += escapeText(src.slice(last, m.index))
    last = m.index + m[0].length
    if (!m[2]) continue // a comment
    const closing = m[1] === "/"
    const tag = m[2].toLowerCase()
    if (!ALLOWED_TAGS.has(tag)) continue
    if (closing) { if (tag !== "br" && tag !== "hr") out += `</${tag}>`; continue }
    if (tag === "a") {
      const href = /href\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(m[3])
      const url = (href?.[1] ?? href?.[2] ?? "").trim()
      out += /^(https?:\/\/|mailto:)/i.test(url) ? `<a href="${url.replace(/"/g, "&quot;")}" target="_blank" rel="noopener noreferrer">` : "<a>"
    } else {
      out += `<${tag}>`
    }
  }
  out += escapeText(src.slice(last))
  return out
}

/** Old text blocks stored plain text with line breaks. */
export function plainToHtml(text: string): string {
  return String(text ?? "")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("")
}

/** Plain-text version of formatted text, for short previews. */
export const htmlToText = (html: string) => String(html ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim()

/** Formatted text as plain text with line breaks, for places that can't show formatting (like a mailto link). */
export function htmlToPlain(html: string): string {
  return String(html ?? "")
    .replace(/<li>/gi, "• ")
    .replace(/<\/(p|h2|h3|li|blockquote|pre)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<a [^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/gi, "$2 ($1)")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}
