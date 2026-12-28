"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { FIRST_PICTURE, startDownloads } from "./assets"
import type { HouseScene } from "./houseScene"
import { END, GUTTERS_DONE, INTRO_START, SCROLL_START, STEPS } from "./steps"

const LAST = STEPS.length
/** Extra scrolling at the end, while the finished house stays on screen at night. */
const HOLD = 0.55
const SCROLLED = END - SCROLL_START + HOLD

/** Timeline units per second while the build plays by itself: about 2.5 s of framing, then 1.3 s of plywood. */
const introSpeed = (at: number) => (at < 0.86 ? 0.52 : 0.26)
/** Fills the first step of the bar during the automatic part, then one step at a time. */
const barFill = (at: number) => {
  if (at < SCROLL_START) return (at - INTRO_START) / (SCROLL_START - INTRO_START) / LAST
  if (at < 2) return (1 + (at - SCROLL_START) / (2 - SCROLL_START)) / LAST
  return (at < LAST - 1 ? at : LAST - 1 + (at - LAST + 1) / (END - LAST + 1)) / LAST
}

/** Captions leave quickly, and the next one waits until the place is empty. */
const fade = (on: boolean) => `transition-opacity ${on ? "opacity-100 delay-[240ms] duration-500 ease-out" : "pointer-events-none opacity-0 duration-200 ease-in"}`

/** A 3D house: the frame and plywood go up by themselves, then scrolling adds every layer after that. */
export default function BuildSequence() {
  const sectionRef = useRef<HTMLElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const [step, setStep] = useState(0)
  const [waiting, setWaiting] = useState(false)
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading")

  // A reload always plays the build from the start, instead of returning to where the page was left
  useEffect(() => {
    const before = history.scrollRestoration
    history.scrollRestoration = "manual"
    window.scrollTo({ top: 0, behavior: "instant" })
    return () => {
      history.scrollRestoration = before
    }
  }, [])

  useEffect(() => {
    const section = sectionRef.current!
    const canvas = canvasRef.current!
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    let house: HouseScene | undefined
    let frame = 0
    let shown = INTRO_START
    let playing = !calm
    let before = 0
    /** The first picture goes straight to its place instead of gliding there. */
    let first = true
    let cancelled = false
    /** The build waits until the 3D version has fully replaced the opening picture. */
    let startAt = 0
    const goal = () => {
      const { top, height } = section.getBoundingClientRect()
      const done = Math.min(1, Math.max(0, -top / (height - window.innerHeight)))
      return Math.min(END, SCROLL_START + done * SCROLLED)
    }
    const tick = (now: number) => {
      frame = 0
      const seconds = before ? Math.min(0.05, (now - before) / 1000) : 1 / 60
      before = now
      const to = goal()
      // Opened further down the page: go straight to that step
      if (playing && shown === INTRO_START && to > SCROLL_START + 0.3) {
        playing = false
        shown = to
      }
      if (playing) {
        const inView = section.getBoundingClientRect().top < window.innerHeight * 0.4
        if (!house || !inView) {
          before = 0
          return
        }
        if (now < startAt) {
          house.render(shown)
          before = 0
          request()
          return
        }
        // Scrolling early hurries the frame along instead of skipping it
        shown = Math.min(SCROLL_START, shown + seconds * introSpeed(shown) * (to > SCROLL_START ? 5 : 1))
        playing = shown < SCROLL_START
      } else {
        const gap = to - shown
        shown = calm || Math.abs(gap) < 0.001 ? to : shown + gap * (1 - Math.exp(-7 * seconds))
      }
      const gliding = house?.render(shown, calm || first ? undefined : seconds)
      if (house) first = false
      setStep(shown < SCROLL_START + 0.02 ? 0 : Math.min(LAST - 1, Math.floor(shown + 0.02)))
      setWaiting(!playing && shown < SCROLL_START + 0.02)
      if (barRef.current) barRef.current.style.transform = `scaleX(${barFill(shown)})`
      if (playing || gliding || shown !== to) request()
      else before = 0
    }
    const request = () => {
      if (!frame) frame = requestAnimationFrame(tick)
    }
    const resize = () => {
      house?.resize(canvas.clientWidth, canvas.clientHeight)
      request()
    }

    startDownloads()
    Promise.all([import("./houseScene"), import("./lakeView").then(({ loadLakePhoto }) => loadLakePhoto()), import("./landscape").then(({ loadLandscape }) => loadLandscape())])
      .then(async ([{ createHouseScene }, photo, landscape]) => {
        if (cancelled) return
        const scene = createHouseScene(canvas, photo, landscape)
        scene.resize(canvas.clientWidth, canvas.clientHeight)
        await scene.prepare()
        if (cancelled) return scene.dispose()
        house = scene
        startAt = performance.now() + 300
        setStatus("ready")
        resize()
      })
      .catch((error) => {
        if (cancelled) return
        console.error(error)
        playing = false
        setStatus("failed")
        request()
      })

    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    window.addEventListener("scroll", request, { passive: true })
    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener("scroll", request)
      house?.dispose()
    }
  }, [])

  const goTo = (i: number) => {
    const section = sectionRef.current!
    const distance = section.offsetHeight - window.innerHeight
    window.scrollTo({ top: section.offsetTop + (i ? (distance * ((i === LAST - 1 ? GUTTERS_DONE : i + 0.8) - SCROLL_START)) / SCROLLED : 0), behavior: "smooth" })
  }

  const ending = step === LAST - 1

  return (
    <section ref={sectionRef} className="build-sequence relative bg-black" style={{ height: `${SCROLLED * 95 + 100}vh` }} aria-label="How we build an exterior">
      <div className="sticky top-0 h-svh overflow-hidden">
        {/* The first picture of the build, already drawn: on screen at once, until the 3D version takes over in the same spot */}
        <picture>
          <source media="(min-aspect-ratio: 1/1)" srcSet={FIRST_PICTURE.wide.src} />
          <img
            src={FIRST_PICTURE.tall.src}
            alt=""
            fetchPriority="high"
            className="absolute inset-0 h-full w-full object-cover object-[50%_33%] [@media(min-aspect-ratio:1/1)]:object-[50%_41%]"
          />
        </picture>
        <canvas
          ref={canvasRef}
          aria-hidden
          className={`absolute inset-0 h-full w-full transition-opacity duration-200 ${status === "ready" ? "opacity-100" : "opacity-0"}`}
        />
        {/* The same height on every step, so it never moves */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[42%] bg-gradient-to-t from-black from-62% to-transparent lg:h-[31%] lg:from-55%" />

        {/* Every caption sits in exactly the same place. The old one is gone before the next appears, and steps passed at speed never show */}
        <div className="absolute inset-x-6 bottom-[88px] grid sm:inset-x-10 lg:inset-x-20 lg:bottom-[96px] xl:inset-x-28">
          {STEPS.map((s, i) => (
            <div key={s.label} className={`col-start-1 row-start-1 self-end lg:flex lg:items-end lg:justify-between lg:gap-16 ${fade(i === step)}`}>
              <div>
                <p className="mb-4 flex items-center gap-4 text-[10px] font-medium uppercase tracking-[0.36em] text-white">
                  <span className="h-px w-10 shrink-0 bg-[#14008B]" />
                  {i + 1} / {STEPS.length} · {s.label}
                </p>
                <h2 className="mb-4 whitespace-nowrap font-display font-black uppercase leading-[0.9] tracking-[-0.01em] text-white lg:mb-0" style={{ fontSize: "clamp(42px, 4.6vw, 76px)" }}>
                  {s.title}
                </h2>
              </div>
              <p className="min-h-[3lh] max-w-[430px] text-[15px] font-light leading-relaxed tracking-wide text-white lg:min-h-[2lh] lg:w-[430px] lg:shrink-0">{s.text}</p>
            </div>
          ))}
        </div>
        {/* One line under the caption, for the hint on the first step and the links on the last */}
        <div className="absolute bottom-9 left-6 grid h-9 items-center sm:left-10 lg:bottom-[46px] lg:left-auto lg:right-20 lg:w-[430px] xl:right-28">
          <p className={`col-start-1 row-start-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-white lg:tracking-[0.26em] ${fade(step === 0 && waiting)}`}>Scroll to add the layers</p>
          <div className={`col-start-1 row-start-1 flex items-center gap-x-4 lg:gap-x-8 ${fade(ending)}`}>
            <Link
              href="/contact"
              tabIndex={ending ? 0 : -1}
              className="cta flex h-9 items-center border border-[#14008B] px-3 text-[10px] font-semibold uppercase tracking-[0.1em] text-white hover:bg-[#14008B] lg:px-6 lg:tracking-[0.24em]"
            >
              Free Estimate
            </Link>
            <Link
              href="/gutters"
              tabIndex={ending ? 0 : -1}
              className="border-b border-white/40 pb-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-white hover:border-white lg:tracking-[0.24em]"
            >
              Our gutter work
            </Link>
          </div>
        </div>

        {status === "failed" && (
          <p className="absolute inset-x-6 top-32 text-center text-[13px] text-white">The 3D view could not load on this device. The steps are described below as you scroll.</p>
        )}
        <p className="absolute bottom-3 left-6 text-[9px] tracking-wide text-white/70 sm:left-10 lg:bottom-[52px] lg:left-20 xl:left-28">
          Background photo:{" "}
          <a href="https://commons.wikimedia.org/wiki/File:Okanagan_Valley_and_Kalamalka_Lake,_British_Columbia.jpg" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-white">
            Judy Gallagher
          </a>
          ,{" "}
          <a href="https://creativecommons.org/licenses/by/2.0/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-white">
            CC BY 2.0
          </a>
          , edited
        </p>
        <nav aria-label="Building steps" className="absolute inset-x-0 bottom-0">
          <div className="hidden bg-black/85 lg:grid" style={{ gridTemplateColumns: `repeat(${LAST}, 1fr)` }}>
            {STEPS.map((s, i) => (
              <button
                key={s.label}
                type="button"
                onClick={() => goTo(i)}
                aria-current={i === step ? "step" : undefined}
                className={`whitespace-nowrap px-3 pb-4 pt-3 text-left text-[9px] font-medium uppercase tracking-[0.1em] text-white transition-opacity duration-300 hover:opacity-100 ${i === step ? "opacity-100" : "opacity-55"}`}
              >
                {s.short ?? s.label}
              </button>
            ))}
          </div>
          <div className="h-[3px] bg-white/10">
            <div ref={barRef} className="h-full origin-left bg-[#14008B]" style={{ transform: "scaleX(0)" }} />
          </div>
        </nav>
      </div>
    </section>
  )
}
