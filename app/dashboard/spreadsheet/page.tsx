import { redirect } from "next/navigation"
import { requireAdminPage } from "@/lib/session"

export default async function SpreadsheetPage() {
  await requireAdminPage()
  redirect("https://docs.google.com/spreadsheets/d/1wu0FR2pkU-qHpYOVD36EpwhY4vCZIhzoLsHrVTQm-f4/edit")
}
