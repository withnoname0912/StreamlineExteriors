import Image from "next/image"
import FadeIn from "@/components/ui/FadeIn"

type Photo = { src: string; label: string; caption?: string; position?: string }

type Props = {
  photos: [Photo, Photo, Photo]
  /** "stacked" puts the two smaller photos on top of each other, "columns" sets all three side by side (60/20/20). */
  layout?: "stacked" | "columns"
}

export default function PhotoShowcase({ photos, layout = "stacked" }: Props) {
  const [main, b, c] = photos
  const columns = layout === "columns"

  return (
    <FadeIn>
      <section className="border-b border-white/[0.05]">
        <div
          className="grid grid-cols-1 lg:grid-cols-[3fr_2fr] gap-px bg-white/[0.04]"
          style={{ height: "clamp(360px, 52vh, 600px)" }}
        >
          {/* ── Main large photo ── */}
          <div className="on-dark group relative overflow-hidden h-full">
            <Image
              src={main.src}
              alt={main.label}
              fill
              sizes="(min-width: 1024px) 60vw, 100vw"
              className="object-cover transition-transform duration-[1200ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.05]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/28 via-transparent to-transparent" />
            <div className="absolute bottom-4 right-5">
              <span className="font-mono text-[8px] tracking-[0.22em] text-white">01</span>
            </div>
          </div>

          {/* ── Right side: the two smaller photos ── */}
          <div className={`hidden lg:grid ${columns ? "grid-cols-2" : "grid-rows-2"} gap-px bg-white/[0.04] h-full`}>
            {[b, c].map((photo, i) => (
              <div key={photo.src} className="on-dark group relative overflow-hidden">
                <Image
                  src={photo.src}
                  alt={photo.label}
                  style={{ objectPosition: photo.position }}
                  fill
                  // A tall column is filled by the photo's height, so the photo is wider than the column.
                  sizes={columns ? "(min-width: 1024px) max(20vw, 70vh, 480px), 1px" : "(min-width: 1024px) 40vw, 1px"}
                  className="object-cover transition-transform duration-[900ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.06]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/22 via-transparent to-transparent" />
                <div className="absolute bottom-3 right-4">
                  <span className="font-mono text-[8px] tracking-[0.22em] text-white">
                    0{i + 2}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </FadeIn>
  )
}
