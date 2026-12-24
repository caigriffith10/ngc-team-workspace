import SignInList from "@/components/SignInList"
import { requireAdminPage } from "@/lib/session"

// The Google Apps Script sign-in page (scripts/volunteer-signin), shown inside the app.
const SIGN_IN_URL = "https://script.google.com/macros/s/AKfycbyWMWYOWUVtaqolz--rcY1Ur6CVPHJ7SCcimRGUI7r_AQrwrCdSBCDowulYUqEVeH1i/exec?page=signin"

export default async function SignInPage() {
  await requireAdminPage()
  return (
    <main className="dash-main">
      <h1>Volunteer sign-in</h1>
      <p className="muted">If the form doesn&apos;t appear, <a href={SIGN_IN_URL} target="_blank" rel="noreferrer">open it in a new tab</a>.</p>
      <iframe src={SIGN_IN_URL} title="Volunteer sign-in form" style={{ width: "100%", height: "75vh", border: 0, borderRadius: 8, background: "#fff" }} />
      <SignInList />
    </main>
  )
}
