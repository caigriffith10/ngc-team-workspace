import { redirect } from "next/navigation"
import DashboardNav from "@/components/DashboardNav"
import LockedScreen from "@/components/LockedScreen"
import MobileTables from "@/components/MobileTables"
import ReportFooter from "@/components/ReportFooter"
import ThemeSync from "@/components/ThemeSync"
import { getUser } from "@/lib/session"

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser()
  if (!user) redirect("/")
  // A locked-down account sees only the lock screen: no navigation, no pages.
  if (user.locked) return <div className="dash"><ThemeSync theme={user.theme} /><LockedScreen /></div>

  return (
    <div className="dash">
      <ThemeSync theme={user.theme} />
      <MobileTables />
      <DashboardNav role={user.role} />
      {children}
      <ReportFooter isAdmin={user.role === "Admin"} />
    </div>
  )
}
