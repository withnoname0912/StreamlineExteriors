import { NextResponse } from "next/server"
import { isAdmin } from "@/lib/admin-auth"
import { addRecipient, listRecipients } from "@/lib/recipients"
import { BUSINESS } from "@/lib/site-content"
import { storeConfigured } from "@/lib/store"
import { telegramConfigured } from "@/lib/telegram"

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const storage = storeConfigured()
  try {
    const recipients = storage ? await listRecipients() : []
    return NextResponse.json({
      storage,
      telegram: telegramConfigured(),
      salesEmail: BUSINESS.email,
      recipients: recipients.map(({ id, channel, name, address, detail }) => ({
        id,
        channel,
        name,
        detail,
        address: channel === "email" ? address : null,
      })),
    })
  } catch (err) {
    console.error("Loading recipients failed:", err)
    return NextResponse.json({ error: "Could not load the list. Try again." }, { status: 502 })
  }
}

export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (!storeConfigured()) return NextResponse.json({ error: "Storage is not connected yet." }, { status: 503 })

  const body = await req.json().catch(() => null)
  const name = typeof body?.name === "string" ? body.name.trim().replace(/\s+/g, " ") : ""
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : ""
  if (!name || name.length > 80) return NextResponse.json({ error: "Enter a name." }, { status: 400 })
  if (email.length > 200 || !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email)) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 })
  }
  if (email === BUSINESS.email) {
    return NextResponse.json({ error: "The sales inbox already gets every request." }, { status: 409 })
  }

  try {
    const detail = body.detail === "summary" ? "summary" : "full"
    const error = await addRecipient({ channel: "email", name, address: email, detail })
    if (error) return NextResponse.json({ error }, { status: 409 })
    return NextResponse.json({ ok: true }, { status: 201 })
  } catch (err) {
    console.error("Adding recipient failed:", err)
    return NextResponse.json({ error: "Could not save. Try again." }, { status: 502 })
  }
}
