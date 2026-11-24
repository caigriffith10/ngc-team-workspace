// Light/dark handling. "system" follows the device (and keeps following it if the phone switches);
// "light" or "dark" locks the site to that look no matter what the device does.
export type ThemeChoice = "light" | "dark" | "system"

export const THEME_KEY = "ngc.theme"

// Runs in <head> before the page paints, so there's no white flash. It also listens for the device
// switching between light and dark and re-applies, which only changes anything when the choice is "system".
export const themeScript = `(function(){var m=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)");function a(){var t=null;try{t=localStorage.getItem("${THEME_KEY}")}catch(e){}var d=t==="dark"||(t!=="light"&&!!m&&m.matches);var r=document.documentElement;if(d)r.setAttribute("data-theme","dark");else r.removeAttribute("data-theme")}a();window.__ngcApplyTheme=a;if(m){if(m.addEventListener)m.addEventListener("change",a);else if(m.addListener)m.addListener(a)}})()`

/** Remember the choice on this device and apply it right away. */
export function applyTheme(choice: ThemeChoice) {
  try { localStorage.setItem(THEME_KEY, choice) } catch {}
  const w = window as Window & { __ngcApplyTheme?: () => void }
  if (w.__ngcApplyTheme) return w.__ngcApplyTheme()
  const dark = choice === "dark" || (choice === "system" && window.matchMedia?.("(prefers-color-scheme: dark)").matches)
  if (dark) document.documentElement.setAttribute("data-theme", "dark")
  else document.documentElement.removeAttribute("data-theme")
}

/** The choice saved on this device ("system" if none). */
export function storedTheme(): ThemeChoice {
  try {
    const t = localStorage.getItem(THEME_KEY)
    if (t === "light" || t === "dark") return t
  } catch {}
  return "system"
}
