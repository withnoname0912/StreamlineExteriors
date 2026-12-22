import { NextResponse } from "next/server"
import { isAdmin } from "@/lib/admin-auth"
import { sendTest } from "@/lib/lead-notifications"
import { listRecipients, removeRecipient, setRecipientDetail } from "@/lib/recipients"

type Context = { params: Promise<{ id: string }> }

const unauthorized = () => NextResponse.json({ error: "Unauthorized" }, { status: 401 })
const notFound = () => NextResponse.json({ error: "Not on the list any more." }, { status: 404 })
const failed = (err: unknown, error: string) => {
  console.error(error, err)
  return NextResponse.json({ error }, { status: 502 })
}

/** Sends a test notification. */
export async function POST(_req: Request, { params }: Context) {
  if (!(await isAdmin())) return unauthorized()
  const { id } = await params
  try {
    const recipient = (await listRecipients()).find((r) => r.id === id)
    if (!recipient) return notFound()
    await sendTest(recipient)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return failed(err, "The test could not be sent.")
  }
}

export async function PATCH(req: Request, { params }: Context) {
  if (!(await isAdmin())) return unauthorized()
  const { id } = await params
  const detail = (await req.json().catch(() => null))?.detail
  if (detail !== "full" && detail !== "summary") {
    return NextResponse.json({ error: "Invalid setting." }, { status: 400 })
  }
  try {
    return (await setRecipientDetail(id, detail)) ? NextResponse.json({ ok: true }) : notFound()
  } catch (err) {
    return failed(err, "Could not save. Try again.")
  }
}

export async function DELETE(_req: Request, { params }: Context) {
  if (!(await isAdmin())) return unauthorized()
  const { id } = await params
  try {
    return (await removeRecipient(id)) ? NextResponse.json({ ok: true }) : notFound()
  } catch (err) {
    return failed(err, "Could not remove. Try again.")
  }
}
