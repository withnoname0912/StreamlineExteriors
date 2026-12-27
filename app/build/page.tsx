import type { Metadata } from "next"
import BuildSequence from "@/components/build/BuildSequence"
import { isAdmin } from "@/lib/admin-auth"
import PreviewLogin from "./PreviewLogin"

export const metadata: Metadata = {
  title: "Preview | Streamline Exteriors",
  robots: { index: false, follow: false },
}

// The password is checked on every visit, never at build time
export const dynamic = "force-dynamic"

/** Not public yet: opens with the admin password. PREVIEW_OPEN is only for a computer running the site locally. */
export default async function BuildPage() {
  const allowed = (await isAdmin()) || process.env.PREVIEW_OPEN === "1"
  if (!allowed) return <PreviewLogin />
  return (
    <main>
      <h1 className="sr-only">How we build an exterior, layer by layer</h1>
      <BuildSequence />
    </main>
  )
}
