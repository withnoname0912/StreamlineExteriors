"use client"

import Image from "next/image"
import { useRef, useState, useEffect } from "react"
import Link from "next/link"
import { AnimatePresence, useReducedMotion, useScroll, useTransform } from "framer-motion"
import * as m from "framer-motion/m"

const SLIDE_DURATION = 6000
const PRELOAD_DELAY = 2500

export default function Hero({ slides }: { slides: string[] }) {
  const sectionRef = useRef<HTMLElement>(null)
  const shouldReduceMotion = useReducedMotion()
  const [activeIndex, setActiveIndex] = useState(0)
  const [preloadNext, setPreloadNext] = useState(false)

  useEffect(() => {
    if (shouldReduceMotion) return
    // Fetch the next photo once the page has settled, so the change is seamless
    const preload = setTimeout(() => setPreloadNext(true), PRELOAD_DELAY)
    const advance = setTimeout(() => setActiveIndex((activeIndex + 1) % slides.length), SLIDE_DURATION)
    return () => {
      clearTimeout(preload)
      clearTimeout(advance)
    }
  }, [activeIndex, slides.length, shouldReduceMotion])

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start start", "end start"],
  })

  const contentY = useTransform(scrollYProgress, [0, 1], shouldReduceMotion ? ["0%", "0%"] : ["0%", "14%"])
  const bgY = useTransform(scrollYProgress, [0, 1], shouldReduceMotion ? ["0%", "0%"] : ["0%", "22%"])

  return (
    <section
      ref={sectionRef}
      className="relative flex min-h-screen flex-col overflow-hidden bg-black"
      aria-label="Hero"
    >
      {/* ── Background photos ── */}
      <m.div className="absolute inset-0 will-change-transform" style={{ y: bgY }}>
        {/* initial={false}: the first photo is there from the start, not faded in */}
        <AnimatePresence initial={false}>
          <m.div
            key={activeIndex}
            className="absolute"
            style={{ inset: "-8%", zIndex: 1 }}
            initial={{ opacity: 0, scale: 1.06 }}
            animate={{ opacity: 1, scale: 1.0, transition: { duration: 1.8, ease: [0.25, 0.1, 0.25, 1] } }}
            exit={{ opacity: 0, scale: 1.0, transition: { duration: 1.0, ease: [0.4, 0, 1, 1] } }}
          >
            <Image
              src={slides[activeIndex]}
              alt=""
              fill
              preload={activeIndex === 0}
              loading={activeIndex === 0 ? undefined : "eager"}
              sizes="116vw"
              className="object-cover"
            />
          </m.div>
        </AnimatePresence>
        {preloadNext && (
          <div className="absolute opacity-0" style={{ inset: "-8%" }} aria-hidden>
            <Image src={slides[(activeIndex + 1) % slides.length]} alt="" fill loading="eager" sizes="116vw" />
          </div>
        )}
      </m.div>

      {/* ── Overlays for readability ── */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-gradient-to-b from-black/80 via-black/40 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-black via-black/85 to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 left-0 w-3/4 bg-gradient-to-r from-black/60 via-black/18 to-transparent" />
      <div className="pointer-events-none absolute inset-0 bg-black/22" />

      {/* ── Main content ── */}
      <m.div
        className="relative flex flex-1 flex-col justify-center px-6 pb-36 pt-44 sm:px-10 lg:px-20 xl:px-28"
        style={{ y: contentY }}
      >
        <div className="max-w-[920px]">
          <div className="hero-fade mb-10 flex items-center gap-4" style={{ animationDelay: "0.1s" }}>
            <div className="h-px w-10 shrink-0 bg-[#14008B]" />
            <p className="text-[10px] font-medium uppercase tracking-[0.42em] text-white/78">
              Western Canadian Exterior Systems
            </p>
          </div>

          <h1
            className="mb-10 font-display font-black uppercase leading-[0.88] tracking-[-0.01em] text-white"
            style={{ fontSize: "clamp(58px, 8.5vw, 130px)" }}
          >
            <span className="block overflow-hidden">
              <span className="hero-line block" style={{ animationDelay: "0.15s" }}>
                Built For Climate.
              </span>
            </span>{" "}
            <span className="block overflow-hidden">
              <span
                className="hero-line block"
                style={{
                  animationDelay: "0.25s",
                  WebkitTextStroke: "1.5px rgba(255,255,255,0.36)",
                  color: "rgba(0,0,0,0)",
                }}
              >
                Designed To Last.
              </span>
            </span>
          </h1>

          <p
            className="hero-fade mb-12 max-w-[400px] text-[15px] font-light leading-relaxed tracking-wide text-white/85"
            style={{ animationDelay: "0.35s" }}
          >
            Premium residential and commercial exterior solutions
            <br className="hidden sm:block" /> across BC &amp; Alberta.
          </p>

          <div className="hero-fade flex flex-col items-start gap-4 sm:flex-row" style={{ animationDelay: "0.45s" }}>
            <Link
              href="/contact"
              className="group relative inline-flex items-center gap-3 overflow-hidden border border-white/22 px-8 py-[15px] text-[11px] font-semibold uppercase tracking-[0.26em] text-white"
            >
              <span className="absolute inset-0 bg-white translate-y-full group-hover:translate-y-0 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]" />
              <span className="relative group-hover:text-black transition-colors duration-300">Get Estimate</span>
              <span className="relative group-hover:text-black transition-colors duration-300"><ArrowRight /></span>
            </Link>

            <Link
              href="/projects"
              className="group inline-flex items-center gap-3 px-8 py-[15px] text-[11px] font-semibold uppercase tracking-[0.26em] text-white"
            >
              <span className="relative">
                View Projects
                <span className="absolute -bottom-px left-0 h-px w-0 bg-white/40 transition-all duration-300 ease-out group-hover:w-full" />
              </span>
              <span className="translate-x-0 transition-transform duration-300 group-hover:translate-x-1.5">
                <ArrowRight />
              </span>
            </Link>
          </div>
        </div>
      </m.div>

      {/* ── Slide dots: thin lines with a comfortable click area ── */}
      <div className="absolute bottom-6 left-1/2 z-20 flex -translate-x-1/2 items-center">
        {slides.map((slide, i) => (
          <button
            key={slide}
            onClick={() => setActiveIndex(i)}
            className="px-1 py-4"
            aria-label={`Show photo ${i + 1} of ${slides.length}`}
            aria-current={i === activeIndex}
          >
            <span
              className="block h-[2px] transition-all duration-400"
              style={{
                width: i === activeIndex ? "20px" : "8px",
                backgroundColor: i === activeIndex ? "rgba(255,255,255,0.8)" : "rgba(255,255,255,0.4)",
              }}
            />
          </button>
        ))}
      </div>

      {/* Bottom accent line */}
      <div
        className="absolute inset-x-0 bottom-0 h-px"
        style={{
          background:
            "linear-gradient(to right, transparent 0%, rgba(20,0,139,0.6) 30%, rgba(20,0,139,0.6) 70%, transparent 100%)",
        }}
      />
    </section>
  )
}

function ArrowRight() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden>
      <path
        d="M2 6H10M10 6L6 2M10 6L6 10"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
