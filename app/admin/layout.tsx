import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Admin — Streamline Exteriors",
  robots: { index: false, follow: false },
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className="on-dark">{children}</div>
}
