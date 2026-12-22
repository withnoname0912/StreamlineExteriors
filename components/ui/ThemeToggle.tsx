"use client"

import { toggleTheme } from "@/lib/theme"

/** Shows the version you would switch to: a sun on dark, a moon on light. */
export default function ThemeToggle({ className = "" }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={`flex h-10 w-10 shrink-0 items-center justify-center text-white/65 hover:text-white transition-colors duration-300 ${className}`}
    >
      <span className="dark-only">
        <span className="sr-only">Switch to light version</span>
        <svg width="17" height="17" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" aria-hidden>
          <circle cx="9" cy="9" r="3.4" />
          <path d="M9 1.5v1.8M9 14.7v1.8M1.5 9h1.8M14.7 9h1.8M3.7 3.7l1.3 1.3M13 13l1.3 1.3M3.7 14.3L5 13M13 5l1.3-1.3" />
        </svg>
      </span>
      <span className="light-only">
        <span className="sr-only">Switch to dark version</span>
        <svg width="17" height="17" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" aria-hidden>
          <path d="M15.2 10.9A6.7 6.7 0 0 1 7.1 2.8a6.7 6.7 0 1 0 8.1 8.1Z" />
        </svg>
      </span>
    </button>
  )
}
