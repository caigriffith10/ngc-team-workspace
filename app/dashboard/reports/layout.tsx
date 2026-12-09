import { requireAdminPage } from "@/lib/session"

// Reports are for admins (upper leadership) only.
export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireAdminPage()
  return children
}
