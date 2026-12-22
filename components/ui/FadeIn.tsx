"use client"

import { useRef } from "react"
import {  useInView } from "framer-motion"
import * as m from "framer-motion/m"

type Ease4 = [number, number, number, number]
const EASE: Ease4 = [0.22, 1, 0.36, 1]

type Props = {
  children: React.ReactNode
  delay?: number
  y?: number
  className?: string
  once?: boolean
}

export default function FadeIn({ children, delay = 0, y = 18, className, once = true }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { once, margin: "-6%" })

  return (
    <m.div
      ref={ref}
      className={className}
      initial={{ opacity: 0, y }}
      animate={inView ? { opacity: 1, y: 0 } : {}}
      transition={{ delay, duration: 0.88, ease: EASE }}
    >
      {children}
    </m.div>
  )
}
