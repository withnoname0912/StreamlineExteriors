import type { Metadata } from "next"
import Link from "next/link"
import ProjectsGallery from "@/components/projects/ProjectsGallery"
import { readPublishedProjects } from "@/lib/projects-db"
import { OG_IMAGES } from "@/lib/seo"

export const metadata: Metadata = {
  title: "Projects | Exterior Construction Gallery — BC & Alberta | Streamline Exteriors",
  description:
    "Residential estates, strata complexes, commercial facades, and mountain homes across British Columbia and Alberta. View Streamline Exteriors' project portfolio — family owned since 1994.",
  keywords: [
    "exterior construction projects BC",
    "siding projects Kelowna Vernon Salmon Arm",
    "commercial exterior projects BC",
    "multifamily siding projects BC Alberta",
    "James Hardie siding projects BC",
    "exterior renovation portfolio BC",
    "Streamline Exteriors projects",
  ],
  alternates: { canonical: "https://www.streamlineexteriors.ca/projects" },
  openGraph: {
    images: OG_IMAGES,
    title: "Projects | Exterior Construction Gallery — BC & Alberta",
    description:
      "Residential estates, strata complexes, commercial facades — one standard across BC and Alberta. Streamline Exteriors project portfolio.",
    type: "website",
    url: "https://www.streamlineexteriors.ca/projects",
  },
}

export default function ProjectsPage() {
  return (
    <main className="bg-black min-h-screen">

      <ProjectsGallery projects={readPublishedProjects()} />

      {/* ── CTA ── */}
      <section className="border-t border-white/[0.05]">
        <div className="max-w-[1400px] mx-auto px-6 sm:px-10 lg:px-20 xl:px-28 py-24 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-12">
          <div>
            <div className="flex items-center gap-4 mb-6">
              <div className="h-px w-10 bg-[#14008B]" />
              <span className="text-[10px] font-medium uppercase tracking-[0.42em] text-white">
                Start Your Project
              </span>
            </div>
            <h2
              className="font-display font-black text-white uppercase leading-[0.88] tracking-[-0.02em] mb-5"
              style={{ fontSize: "clamp(32px, 4.5vw, 72px)" }}
            >
              Your Exterior
              <br />
              <span style={{ WebkitTextStroke: "1.5px rgba(var(--ink),0.22)", color: "transparent" }}>
                Next.
              </span>
            </h2>
            <p className="text-white text-[15px] font-light leading-[1.72] tracking-wide max-w-[440px]">
              Free estimates. Fixed scopes. 30 years across BC and Alberta.
            </p>
          </div>
          <div className="flex flex-col gap-3 lg:min-w-[240px]">
            <Link
              href="/contact"
              className="cta group relative inline-flex items-center justify-between gap-4 overflow-hidden border border-[#14008B] px-7 py-5 text-[11px] font-semibold uppercase tracking-[0.24em] text-white"
            >
              <span className="absolute inset-0 translate-y-full bg-[#14008B] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-y-0" />
              <span className="relative">Get a Free Estimate</span>
              <span className="relative w-8 h-8 border border-white/20 group-hover:border-white/40 flex items-center justify-center shrink-0 transition-colors duration-300">
                <svg width="12" height="12" viewBox="0 0 13 13" fill="none">
                  <path d="M2 6.5H11M11 6.5L6.5 2M11 6.5L6.5 11" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            </Link>
            <Link
              href="/locations"
              className="inline-flex items-center justify-center border border-white/[0.12] px-7 py-5 text-[11px] font-semibold uppercase tracking-[0.24em] text-white hover:border-white/28 transition-all duration-300"
            >
              View Locations
            </Link>
          </div>
        </div>
      </section>

    </main>
  )
}
