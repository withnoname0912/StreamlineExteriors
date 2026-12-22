import { createHmac } from "crypto"

const TIMEOUT_MS = 8000
const WEBHOOK_URL = "https://www.streamlineexteriors.ca/api/telegram/webhook"

export const telegramConfigured = () => !!process.env.TELEGRAM_BOT_TOKEN

async function call<T>(method: string, body: object): Promise<T> {
  const token = process.env.TELEGRAM_BOT_TOKEN
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not set")
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.ok) throw new Error(`Telegram ${method} responded ${res.status}: ${data.description ?? ""}`)
  return data.result as T
}

/** Proves that a webhook call really comes from Telegram. */
export function webhookSecret(): string {
  return createHmac("sha256", "telegram-webhook").update(process.env.TELEGRAM_BOT_TOKEN ?? "").digest("hex")
}

export async function sendTelegram(chatId: string, text: string): Promise<void> {
  // Telegram's limit is 4096 characters
  await call("sendMessage", {
    chat_id: chatId,
    text: text.length > 4000 ? `${text.slice(0, 4000)}...` : text,
    link_preview_options: { is_disabled: true },
  })
}

export async function telegramInviteUrl(code: string): Promise<string> {
  await call("setWebhook", { url: WEBHOOK_URL, secret_token: webhookSecret(), allowed_updates: ["message"] })
  const bot = await call<{ username: string }>("getMe", {})
  return `https://t.me/${bot.username}?start=${code}`
}
