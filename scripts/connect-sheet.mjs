// Run once: node scripts/connect-sheet.mjs
// Makes a secret key, saves the sheet link in .env.local, and copies the key so you can paste it into Apps Script.
import { execSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { existsSync, readFileSync, writeFileSync } from "node:fs"

const LINK = "https://script.google.com/macros/s/AKfycbyWMWYOWUVtaqolz--rcY1Ur6CVPHJ7SCcimRGUI7r_AQrwrCdSBCDowulYUqEVeH1i/exec"
const file = process.argv[2] ?? ".env.local"
const env = existsSync(file) ? readFileSync(file, "utf8") : ""
// Running it again keeps the same key, so it never stops matching the script.
const key = env.match(/^VOLUNTEER_SHEET_URL=.*[?&]key=([\w-]+)/m)?.[1] ?? randomBytes(24).toString("base64url")
const line = `VOLUNTEER_SHEET_URL=${LINK}?key=${key}`
writeFileSync(file, /^VOLUNTEER_SHEET_URL=.*$/m.test(env) ? env.replace(/^VOLUNTEER_SHEET_URL=.*$/m, line) : `${env.replace(/\n*$/, "")}\n${line}\n`)
try { execSync("clip", { input: key }) } catch {}
console.log(`Saved to ${file}. Your key (also copied): ${key}
Now:
 1. Apps Script > Project Settings (gear) > Script Properties > Add: property APP_KEY, value = the key. Save.
 2. Hosted site: Vercel > ngc-team-workspace > Settings > Environment Variables > add VOLUNTEER_SHEET_URL
    (value = everything after the = on that line in ${file}), then Deployments > Redeploy.`)
