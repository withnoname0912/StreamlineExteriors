import { listRecipients, type Detail, type Recipient } from "@/lib/recipients"
import { BUSINESS } from "@/lib/site-content"
import { storeConfigured } from "@/lib/store"
import { sendTelegram } from "@/lib/telegram"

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

function leadText(lead: Lead, detail: Detail): string {
  if (detail === "summary") {
    const message = lead.message.replace(/\s+/g, " ")
    return [
      `New lead: ${lead.name}`,
      [lead.service, lead.location].filter(Boolean).join(" · "),
      lead.phone,
      message.length > 160 ? `${message.slice(0, 160).trimEnd()}...` : message,
    ]
      .filter(Boolean)
      .join("\n")
  }
  return [
    `Name: ${lead.name}`,
    `Phone: ${lead.phone}`,
    `Email: ${lead.email}`,
    `Company / Property: ${lead.company || "-"}`,
    `Service: ${lead.service || "Not specified"}`,
    `Location: ${lead.location || "Not specified"}`,
    "",
    "Project description:",
    lead.message,
  ].join("\n")
}

function leadEmail(lead: Lead, to: string, detail: Detail, bcc?: string) {
  return {
    from: process.env.LEAD_EMAIL_FROM || "Streamline Website <onboarding@resend.dev>",
    to: [to],
    ...(bcc ? { bcc: [bcc] } : {}),
    reply_to: lead.email,
    subject: `New website enquiry: ${[lead.name, lead.service, lead.location].filter(Boolean).join(" - ")}`,
    text: `${leadText(lead, detail)}\n\n--\nSent from the contact form on streamlineexteriors.ca. Reply to this email to answer the customer.`,
  }
}

async function resend(path: string, body: object): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) throw new Error("RESEND_API_KEY is not set")
  const res = await fetch(`https://api.resend.com/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`Resend responded ${res.status}: ${await res.text()}`)
}

/**
 * Sends a new lead to the sales inbox and everyone on the admin list.
 * The sales inbox never depends on the list, so a storage problem cannot lose a lead.
 * Returns whether at least one notification went out.
 */
export async function notifyLead(lead: Lead): Promise<boolean> {
  let recipients: Recipient[] = []
  if (storeConfigured()) {
    try {
      recipients = await listRecipients()
    } catch (err) {
      console.error("Could not load the notification list:", err)
    }
  }

  const emails = recipients.filter((r) => r.channel === "email")
  // Optional hidden copy; kept in an env var because this repo is public
  const bcc = process.env.LEAD_EMAIL_BCC?.trim()
  const alreadyListed = emails.some((r) => r.address === bcc?.toLowerCase())

  const jobs = [resend("emails", leadEmail(lead, BUSINESS.email, "full", alreadyListed ? undefined : bcc))]
  // One batch request with a separate email each, so recipients don't see each other
  if (emails.length > 0) jobs.push(resend("emails/batch", emails.map((r) => leadEmail(lead, r.address, r.detail))))
  for (const r of recipients.filter((r) => r.channel === "telegram")) {
    jobs.push(sendTelegram(r.address, leadText(lead, r.detail)))
  }

  const results = await Promise.allSettled(jobs)
  for (const result of results) {
    if (result.status === "rejected") console.error("Lead notification failed:", result.reason)
  }
  return results.some((r) => r.status === "fulfilled")
}

export async function sendTest(recipient: Pick<Recipient, "channel" | "address" | "detail">): Promise<void> {
  const lead: Lead = {
    name: "TEST - no reply needed",
    company: "",
    phone: BUSINESS.phone.primary,
    email: BUSINESS.email,
    location: "",
    service: "",
    message: "This is a test from the website admin page. Notifications are working.",
  }
  if (recipient.channel === "email") await resend("emails", leadEmail(lead, recipient.address, recipient.detail))
  else await sendTelegram(recipient.address, leadText(lead, recipient.detail))
}
