import { NextResponse } from "next/server"
import { isAdmin } from "@/lib/admin-auth"
import { INVITE_HOURS, createInvite } from "@/lib/recipients"
import { storeConfigured } from "@/lib/store"
import { telegramConfigured, telegramInviteUrl } from "@/lib/telegram"

export async function POST() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (!storeConfigured() || !telegramConfigured()) {
    return NextResponse.json({ error: "Telegram is not connected yet." }, { status: 503 })
  }
  try {
    return NextResponse.json({ url: await telegramInviteUrl(await createInvite()), hours: INVITE_HOURS })
  } catch (err) {
    console.error("Creating Telegram invite failed:", err)
    return NextResponse.json({ error: "Could not create the invite link. Try again." }, { status: 502 })
  }
}
