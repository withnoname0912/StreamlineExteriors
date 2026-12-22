import { createHash, createHmac, timingSafeEqual } from "crypto"
import { cookies } from "next/headers"

export const SESSION_COOKIE = "admin_session"
export const SESSION_SECONDS = 60 * 60 * 12

export function safeEqual(a: string, b: string): boolean {
  const hash = (s: string) => createHash("sha256").update(s).digest()
  return timingSafeEqual(hash(a), hash(b))
}

export function passwordMatches(attempt: string): boolean {
  const password = process.env.ADMIN_PASSWORD
  return !!password && safeEqual(attempt, password)
}

// Signed with the admin password, so changing the password signs everyone out
function sign(expires: string): string {
  return createHmac("sha256", `admin-session:${process.env.ADMIN_PASSWORD}`).update(expires).digest("base64url")
}

export function createSession(): string {
  const expires = String(Date.now() + SESSION_SECONDS * 1000)
  return `${expires}.${sign(expires)}`
}

export async function isAdmin(): Promise<boolean> {
  if (!process.env.ADMIN_PASSWORD) return false
  const value = (await cookies()).get(SESSION_COOKIE)?.value
  if (!value) return false
  const [expires, signature] = value.split(".")
  if (!expires || !signature || !safeEqual(signature, sign(expires))) return false
  return Number(expires) > Date.now()
}
