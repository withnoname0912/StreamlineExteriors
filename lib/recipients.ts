import { randomUUID } from "crypto"
import { hashDelete, hashSet, hashValues, setWithExpiry, take } from "@/lib/store"

export type Detail = "full" | "summary"
export type Recipient = {
  id: string
  channel: "email" | "telegram"
  name: string
  /** Email address, or Telegram chat id */
  address: string
  detail: Detail
  createdAt: number
}

const KEY = "notify:recipients"
const MAX_RECIPIENTS = 20
export const INVITE_HOURS = 24

export async function listRecipients(): Promise<Recipient[]> {
  const values = await hashValues(KEY)
  return values.map((v) => JSON.parse(v) as Recipient).sort((a, b) => a.createdAt - b.createdAt)
}

/** Returns an error message, or null when saved. */
export async function addRecipient(input: Omit<Recipient, "id" | "createdAt">): Promise<string | null> {
  const existing = await listRecipients()
  if (existing.some((r) => r.channel === input.channel && r.address === input.address)) return "Already on the list."
  if (existing.length >= MAX_RECIPIENTS) return `The list is full (${MAX_RECIPIENTS} people).`
  const recipient: Recipient = { ...input, id: randomUUID(), createdAt: Date.now() }
  await hashSet(KEY, recipient.id, JSON.stringify(recipient))
  return null
}

export async function setRecipientDetail(id: string, detail: Detail): Promise<boolean> {
  const recipient = (await listRecipients()).find((r) => r.id === id)
  if (!recipient) return false
  await hashSet(KEY, id, JSON.stringify({ ...recipient, detail }))
  return true
}

export async function removeRecipient(id: string): Promise<boolean> {
  return hashDelete(KEY, id)
}

export async function createInvite(): Promise<string> {
  const code = randomUUID().replaceAll("-", "")
  await setWithExpiry(`notify:invite:${code}`, "1", INVITE_HOURS * 3600)
  return code
}

export async function redeemInvite(code: string): Promise<boolean> {
  return (await take(`notify:invite:${code}`)) !== null
}
