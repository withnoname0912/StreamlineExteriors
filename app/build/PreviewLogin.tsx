"use client"

import { useState } from "react"

export default function PreviewLogin() {
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [checking, setChecking] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setChecking(true)
    setError("")
    try {
      const res = await fetch("/api/admin/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      })
      if (res.ok) return window.location.reload()
      setError((await res.json().catch(() => null))?.error ?? "Something went wrong. Please try again.")
    } catch {
      setError("No connection. Please try again.")
    }
    setChecking(false)
  }

  return (
    <main className="flex min-h-svh items-center bg-black px-6 pb-20 pt-32 sm:px-10 lg:px-20 xl:px-28">
      <form onSubmit={submit} className="w-full max-w-[430px]">
        <h1 className="mb-6 font-display text-[42px] font-black uppercase leading-[0.9] text-white lg:text-[64px]">Private preview.</h1>
        <label htmlFor="preview-password" className="mb-3 block text-[15px] font-light tracking-wide text-white">
          Enter the admin password to see this page.
        </label>
        <input
          id="preview-password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          aria-describedby="preview-error"
          className="mb-4 h-12 w-full border border-white/40 bg-transparent px-4 text-[16px] text-white outline-none focus:border-white"
        />
        <button type="submit" disabled={checking} className="cta h-12 border border-[#14008B] px-8 text-[11px] font-semibold uppercase tracking-[0.26em] text-white transition-colors duration-300 hover:bg-[#14008B] disabled:opacity-60">
          {checking ? "Checking" : "Open"}
        </button>
        <p id="preview-error" role="alert" className="mt-4 min-h-6 text-[14px] text-white">{error}</p>
      </form>
    </main>
  )
}
