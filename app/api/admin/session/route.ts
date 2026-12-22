import { NextResponse } from "next/server"
import { SESSION_COOKIE, SESSION_SECONDS, createSession, passwordMatches } from "@/lib/admin-auth"
import { countInWindow } from "@/lib/store"

const MAX_ATTEMPTS = 10
const WINDOW_SECONDS = 15 * 60

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown"
  if ((await countInWindow(`admin:login:${ip}`, WINDOW_SECONDS)) > MAX_ATTEMPTS) {
    return NextResponse.json({ error: "Too many attempts. Try again in 15 minutes." }, { status: 429 })
  }

  const body = await req.json().catch(() => null)
  if (typeof body?.password !== "string" || !passwordMatches(body.password)) {
    return NextResponse.json({ error: "Incorrect password." }, { status: 401 })
  }

  const res = NextResponse.json({ ok: true })
  res.cookies.set(SESSION_COOKIE, createSession(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_SECONDS,
  })
  return res
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true })
  res.cookies.delete(SESSION_COOKIE)
  return res
}
