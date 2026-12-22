import { NextResponse } from "next/server"
import { safeEqual } from "@/lib/admin-auth"
import { addRecipient, listRecipients, redeemInvite, removeRecipient } from "@/lib/recipients"
import { sendTelegram, telegramConfigured, webhookSecret } from "@/lib/telegram"

/** Called by Telegram when someone writes to the bot. Joining needs an invite code from the admin page. */
export async function POST(req: Request) {
  const secret = req.headers.get("x-telegram-bot-api-secret-token") ?? ""
  if (!telegramConfigured() || !safeEqual(secret, webhookSecret())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const message = (await req.json().catch(() => null))?.message
  const text = typeof message?.text === "string" ? message.text.trim() : ""
  if (message?.chat?.type !== "private") return NextResponse.json({ ok: true })
  const chatId = String(message.chat.id)

  let reply: string | null = null
  const start = text.match(/^\/start ([a-f0-9]{32})$/)
  if (start) {
    if (await redeemInvite(start[1])) {
      const name = [message.from?.first_name, message.from?.last_name].filter(Boolean).join(" ").slice(0, 80)
      const error = await addRecipient({
        channel: "telegram",
        name: name || "Telegram user",
        address: chatId,
        detail: "summary",
      })
      reply = error ?? "You're set. New website requests will show up here. Send /stop to turn this off."
    } else {
      reply = "This invite link has expired or was already used. Ask for a new one."
    }
  } else if (text === "/stop") {
    const me = (await listRecipients()).find((r) => r.channel === "telegram" && r.address === chatId)
    if (me) await removeRecipient(me.id)
    reply = "Notifications are off."
  }

  if (reply) await sendTelegram(chatId, reply).catch((err) => console.error("Telegram reply failed:", err))
  return NextResponse.json({ ok: true })
}
