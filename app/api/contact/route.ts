import { NextResponse } from "next/server"
import { sendLeadEmail, sendLeadPush, type Lead } from "@/lib/lead-notifications"
import { BUSINESS } from "@/lib/site-content"

const MAX_LENGTH: Record<keyof Lead, number> = {
  name: 100,
  company: 150,
  phone: 40,
  email: 200,
  location: 60,
  service: 60,
  message: 5000,
}

export async function POST(req: Request) {
  let body: Record<string, unknown>
  try {
    const json = await req.json()
    if (!json || typeof json !== "object") throw new Error("not an object")
    body = json
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 })
  }

  // Hidden field that people never see. Bots fill it in: pretend it worked.
  if (body.website) return NextResponse.json({ ok: true })

  const lead = {} as Lead
  for (const key of Object.keys(MAX_LENGTH) as (keyof Lead)[]) {
    const raw = body[key]
    let value = typeof raw === "string" ? raw.trim() : ""
    if (key !== "message") value = value.replace(/\s+/g, " ")
    if (value.length > MAX_LENGTH[key]) {
      return NextResponse.json({ error: `The ${key} field is too long.` }, { status: 400 })
    }
    lead[key] = value
  }

  if (!lead.name || !lead.phone || !lead.message) {
    return NextResponse.json({ error: "Please fill in all required fields." }, { status: 400 })
  }
  if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(lead.email)) {
    return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 })
  }

  // Independent channels: one failing must not stop the other.
  const results = await Promise.allSettled([sendLeadEmail(lead), sendLeadPush(lead)])
  results.forEach((result, i) => {
    if (result.status === "rejected") {
      console.error(`Lead ${i === 0 ? "email" : "push"} failed:`, result.reason)
    }
  })

  // Only tell the customer it failed when nobody was notified.
  if (results.every((r) => r.status === "rejected")) {
    return NextResponse.json(
      { error: `Your message could not be sent. Please call us at ${BUSINESS.phone.primary}.` },
      { status: 502 },
    )
  }
  return NextResponse.json({ ok: true })
}
