import type { MetadataRoute } from "next"
import { CITIES } from "@/lib/site-content"

const BASE = "https://www.streamlineexteriors.ca"

const PAGES: [path: string, priority: number][] = [
  ["", 1.0],
  ["/services", 0.9],
  ["/residential", 0.9],
  ["/commercial", 0.9],
  ["/gutters", 0.9],
  ["/renovation", 0.9],
  ["/locations", 0.85],
  ["/projects", 0.8],
  ["/contact", 0.8],
  ["/about", 0.75],
]

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...PAGES.map(([path, priority]) => ({ url: `${BASE}${path}`, priority })),
    ...CITIES.map((city) => ({ url: `${BASE}/locations/${city.slug}`, priority: 0.85 })),
  ]
}
