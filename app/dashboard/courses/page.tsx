import { redirect } from "next/navigation"

// Courses now live under Training.
export default function CoursesPage() {
  redirect("/dashboard/instructor-courses")
}
