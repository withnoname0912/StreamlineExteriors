"use client"

import Image from "next/image"
import { useState } from "react"
import type { GalleryProject } from "@/lib/projects-db"

type Category = GalleryProject["category"]
type FilterValue = "all" | Category | "commercial-multifamily"

const FILTERS: { label: string; value: FilterValue }[] = [
  { label: "All", value: "all" },
  { label: "Residential", value: "residential" },
  { label: "Commercial & Multifamily", value: "commercial-multifamily" },
  { label: "Gutters", value: "gutters" },
  { label: "Renovation", value: "renovation" },
]

const CATEGORY_LABELS: Record<Category, string> = {
  residential: "Residential",
  commercial: "Commercial",
  multifamily: "Multifamily",
  gutters: "Gutters",
  renovation: "Renovation",
}

export default function ProjectsGallery({ projects }: { projects: GalleryProject[] }) {
  const [active, setActive] = useState<FilterValue>("all")

  const filtered =
    active === "all"
      ? projects
      : active === "commercial-multifamily"
        ? projects.filter((p) => p.category === "commercial" || p.category === "multifamily")
        : projects.filter((p) => p.category === active)

  return (
    <>

      {/* ── Header ── */}
      <section className="pt-44 pb-12 px-6 sm:px-10 lg:px-20 xl:px-28">
        <div className="max-w-[1400px] mx-auto">
          <div className="flex items-center gap-4 mb-10">
            <div className="h-px w-10 bg-[#14008B]" />
            <span className="text-[10px] font-medium uppercase tracking-[0.42em] text-white">
              Project Gallery · BC & Alberta
            </span>
          </div>
          <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-10">
            <h1
              className="font-display font-black text-white uppercase leading-[0.88] tracking-[-0.02em]"
              style={{ fontSize: "clamp(56px, 8vw, 120px)" }}
            >
              The Work
              <br />
              <span style={{ WebkitTextStroke: "1.5px rgba(var(--ink),0.22)", color: "transparent" }}>
                Speaks.
              </span>
            </h1>

            {/* Filter tabs */}
            <div className="flex flex-wrap gap-2">
              {FILTERS.map((f) => (
                <button
                  key={f.value}
                  onClick={() => setActive(f.value)}
                  aria-pressed={active === f.value}
                  className={`px-5 py-2.5 text-[10px] font-semibold uppercase tracking-[0.26em] border transition-all duration-200 ${
                    active === f.value
                      ? "on-dark bg-[#14008B] border-[#14008B] text-white"
                      : "border-white/[0.12] text-white hover:border-white/30"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── Grid ── */}
      <section className="px-6 sm:px-10 lg:px-20 xl:px-28 pb-28">
        <div className="max-w-[1400px] mx-auto">
          {filtered.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {filtered.map((project, i) => (
                <div
                  key={project.id}
                  className="group block bg-surface"
                >
                  {/* Photo */}
                  <div className="on-dark relative overflow-hidden" style={{ aspectRatio: "4/3" }}>
                    <Image
                      src={project.image}
                      alt={`${project.title} — ${project.material}`}
                      fill
                      sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                      loading={i < 3 ? "eager" : "lazy"}
                      className="object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04]"
                      style={{ objectPosition: `${project.imageX ?? 50}% ${project.imageY ?? 50}%` }}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />

                    {/* Category chip */}
                    <div className="absolute bottom-4 left-4">
                      <span className="inline-block bg-black/70 backdrop-blur-sm text-white text-[9px] font-semibold uppercase tracking-[0.28em] px-3 py-1.5 border border-white/[0.12]">
                        {CATEGORY_LABELS[project.category]}
                      </span>
                    </div>

                    {/* Featured dot */}
                    {project.featured && (
                      <div className="absolute top-4 right-4 w-1.5 h-1.5 rounded-full bg-[#14008B]" />
                    )}
                  </div>

                  {/* Info panel */}
                  <div className="px-5 pt-4 pb-5">
                    <h2 className="font-display font-black text-white uppercase leading-[0.94] tracking-[-0.01em] mb-3" style={{ fontSize: "clamp(16px, 1.5vw, 21px)" }}>
                      {project.title}
                    </h2>
                    <p className="text-white text-[11.5px] font-medium tracking-wide leading-snug">
                      {project.material}
                    </p>
                    <p className="text-white/40 text-[10px] tracking-wide mt-0.5">
                      {project.type}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-white/40 text-[14px] font-light tracking-wide py-24 text-center">
              No projects in this category yet — check back soon.
            </p>
          )}
        </div>
      </section>
    </>
  )
}
