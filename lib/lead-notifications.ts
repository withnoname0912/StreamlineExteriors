import { BUSINESS } from "@/lib/site-content"

export type Lead = {
  name: string
  company: string
  phone: string
  email: string
  location: string
  service: string
  message: string
}

const TIMEOUT_MS = 8000

/** Full enquiry by email, via Resend. Replying goes straight to the customer. */
export async function sendLeadEmail(lead: Lead): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) throw new Error("RESEND_API_KEY is not set")

  const text = [
    `Name: ${lead.name}`,
    `Phone: ${lead.phone}`,
    `Email: ${lead.email}`,
    `Company / Property: ${lead.company || "-"}`,
    `Service: ${lead.service || "Not specified"}`,
    `Location: ${lead.location || "Not specified"}`,
    "",
    "Project description:",
    lead.message,
    "",
    "--",
    "Sent from the contact form on streamlineexteriors.ca. Reply to this email to answer the customer.",
  ].join("\n")

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.LEAD_EMAIL_FROM || "Streamline Website <onboarding@resend.dev>",
      to: [BUSINESS.email],
      // Optional hidden copy; kept in an env var because this repo is public
      ...(process.env.LEAD_EMAIL_BCC ? { bcc: [process.env.LEAD_EMAIL_BCC.trim()] } : {}),
      reply_to: lead.email,
      subject: `New website enquiry: ${[lead.name, lead.service, lead.location].filter(Boolean).join(" - ")}`,
      text,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`Resend responded ${res.status}: ${await res.text()}`)
}

/** Short summary as a phone notification, via a Telegram group. */
export async function sendLeadPush(lead: Lead): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN
  const chatId = process.env.TELEGRAM_CHAT_ID
  if (!token || !chatId) throw new Error("TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is not set")

  const message = lead.message.replace(/\s+/g, " ")
  const text = [
    `New lead: ${lead.name}`,
    [lead.service, lead.location].filter(Boolean).join(" · "),
    lead.phone,
    message.length > 160 ? `${message.slice(0, 160).trimEnd()}...` : message,
  ]
    .filter(Boolean)
    .join("\n")

  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, link_preview_options: { is_disabled: true } }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`Telegram responded ${res.status}: ${await res.text()}`)
}
