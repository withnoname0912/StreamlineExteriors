import { OG_IMAGES } from "@/lib/seo"
import type { Metadata } from "next"
import Hero from "@/components/hero/Hero"
import ServicesGrid from "@/components/services/ServicesGrid"
import RegionGrid from "@/components/region-grid/RegionGrid"
import Suppliers from "@/components/suppliers/Suppliers"
import Locations from "@/components/locations/Locations"

import CTA from "@/components/cta/CTA"

export const metadata: Metadata = {
  title: "Streamline Exteriors | Premium Exterior Systems — BC & Alberta",
  description:
    "Family owned since 1994. Streamline Exteriors is BC and Alberta's premier exterior contractor — siding, gutters, windows, commercial facades, and renovation. Gentek certified. $10M insured. Serving Kelowna, Vernon, Salmon Arm, Revelstoke, and Calgary.",
  keywords: [
    "exterior contractor BC",
    "exterior contractor Alberta",
    "siding contractor Kelowna",
    "siding contractor Vernon",
    "siding contractor Salmon Arm",
    "gutters BC",
    "James Hardie installer BC",
    "Gentek certified renovator",
    "GutterGlove leaf guards",
    "commercial exterior contractor BC",
    "multifamily siding BC",
  ],
  openGraph: {
    images: OG_IMAGES,
    title: "Streamline Exteriors | Premium Exterior Systems — BC & Alberta",
    description:
      "Family owned since 1994. Gentek certified. From residential estates to 50-unit strata complexes — one standard across BC and Alberta.",
    type: "website",
    url: "https://www.streamlineexteriors.ca",
    siteName: "Streamline Exteriors",
  },
  alternates: {
    canonical: "https://www.streamlineexteriors.ca",
  },
}

const WEBSITE_SCHEMA = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "Streamline Exteriors",
  url: "https://www.streamlineexteriors.ca",
}

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(WEBSITE_SCHEMA) }} />
      <main className="bg-black">
        {/* 1 · Full-screen cinematic hero */}
        <Hero slides={[
          "/images/projects/real-residential-modern.jpg",
          "/images/projects/real-multifamily.jpg",
          "/images/projects/real-metal-siding.jpg",
          "/images/projects/real-residential-siding.jpg",
          "/images/projects/residential-lakehouse.jpg",
          "/images/projects/commercial-lakeside.jpg",
          "/images/projects/residential-cedar-snow.jpg",
          "/images/projects/residential-farmhouse.jpg",
          "/images/projects/residential-mixed-cladding.jpg",
        ]} />

        {/* 2 · Alternating full-bleed service cards */}
        <ServicesGrid />

        {/* 3 · Photo grid — real project photography */}
        <RegionGrid />

        {/* 5 · Regional locations map */}
        <Locations />

        {/* 6 · Partner / supplier marquee */}
        <Suppliers />

        {/* 7 · Final CTA with stats */}
        <CTA />
      </main>
    </>
  )
}
