// Points the app at the deployed site: node set-url.mjs https://your-site.vercel.app
import fs from "node:fs"
const url = process.argv[2] || process.env.APP_URL
if (!/^https:\/\//.test(url || "")) { console.error("Give the https:// site URL (arg or APP_URL)."); process.exit(1) }
const f = new URL("./capacitor.config.json", import.meta.url)
const c = JSON.parse(fs.readFileSync(f, "utf8"))
c.server = { url, cleartext: false, allowNavigation: [new URL(url).hostname, "www.youtube-nocookie.com"] }
fs.writeFileSync(f, JSON.stringify(c, null, 2) + "\n")
console.log("App will load", url)
