import type { Metadata } from "next"
import { SpeedInsights } from '@vercel/speed-insights/next'
import "./globals.css"
import { themeScript } from "@/lib/theme"

export const metadata: Metadata = {
  title: "NextGen Coders Team Workspace",
  description: "Training courses for NextGen Coders volunteers and instructors.",
  // Plain static path (public/apple-touch-icon.png) so iPhones always find it for "Add to Home Screen".
  icons: { apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }] },
  appleWebApp: { capable: true, title: "NGC Workspace", statusBarStyle: "default" },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body suppressHydrationWarning>
        {children}
        <SpeedInsights />
      </body>
    </html>
  )
}
