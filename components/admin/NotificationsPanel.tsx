"use client"

import { useCallback, useEffect, useState } from "react"

type Detail = "full" | "summary"
type Recipient = { id: string; channel: "email" | "telegram"; name: string; address: string | null; detail: Detail }
type Settings = { storage: boolean; telegram: boolean; salesEmail: string; recipients: Recipient[] }

const BASE = "/api/admin/notifications"
const LABEL = "block text-[10px] font-semibold uppercase tracking-[0.3em] text-white/60 mb-2"
const FIELD =
  "w-full bg-[#141414] border border-white/15 text-white text-[13px] px-4 py-3 outline-none focus:border-white/50 transition-colors placeholder:text-white/35"
const PRIMARY =
  "bg-[#14008B] text-white text-[11px] font-semibold uppercase tracking-[0.24em] px-6 py-3.5 hover:bg-[#1a00b0] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
const SECONDARY =
  "border border-white/20 text-white text-[10px] font-semibold uppercase tracking-[0.2em] px-4 py-2.5 hover:border-white/50 transition-colors disabled:opacity-40"

async function api(path: string, method: string, body?: object) {
  try {
    const res = await fetch(`${BASE}${path}`, {
      method,
      ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
    })
    const data = await res.json().catch(() => ({}))
    return { ok: res.ok, status: res.status, data, error: res.ok ? "" : data.error || "Something went wrong. Try again." }
  } catch {
    return { ok: false, status: 0, data: {}, error: "No connection. Check your internet and try again." }
  }
}

function RecipientRow({
  recipient,
  onChange,
}: {
  recipient: Recipient
  onChange: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null)

  async function run(method: string, body?: object, success?: string) {
    setBusy(true)
    setNote(null)
    const res = await api(`/${recipient.id}`, method, body)
    if (!res.ok) setNote({ text: res.error, error: true })
    else if (success) setNote({ text: success, error: false })
    if (method !== "POST") await onChange()
    setBusy(false)
  }

  return (
    <li className="py-5 border-b border-white/10 flex flex-col lg:flex-row lg:items-center gap-4">
      <div className="flex-1 min-w-0">
        <p className="text-white text-[14px] truncate">{recipient.name}</p>
        <p className="text-white/60 text-[12px] truncate">
          {recipient.channel === "email" ? recipient.address : "Telegram"}
        </p>
        {note && (
          <p role="status" className={`text-[12px] mt-1 ${note.error ? "text-red-400" : "text-white"}`}>
            {note.text}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={`What ${recipient.name} receives`}
          value={recipient.detail}
          disabled={busy}
          onChange={(e) => run("PATCH", { detail: e.target.value })}
          className="bg-[#141414] border border-white/20 text-white text-[12px] px-3 h-[37px] outline-none focus:border-white/50"
        >
          <option value="full">Full details</option>
          <option value="summary">Short summary</option>
        </select>
        <button type="button" disabled={busy} onClick={() => run("POST", undefined, "Test sent.")} className={SECONDARY}>
          Send test
        </button>
        {confirming ? (
          <>
            <button type="button" disabled={busy} onClick={() => run("DELETE")} className={`${SECONDARY} !text-red-400 !border-red-400/50`}>
              Confirm remove
            </button>
            <button type="button" disabled={busy} onClick={() => setConfirming(false)} className={SECONDARY}>
              Cancel
            </button>
          </>
        ) : (
          <button type="button" disabled={busy} onClick={() => setConfirming(true)} className={SECONDARY}>
            Remove
          </button>
        )}
      </div>
    </li>
  )
}

export default function NotificationsPanel({ onSignedOut }: { onSignedOut: () => void }) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [loadError, setLoadError] = useState("")
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [detail, setDetail] = useState<Detail>("full")
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState("")
  const [invite, setInvite] = useState<{ url: string; hours: number } | null>(null)
  const [inviting, setInviting] = useState(false)
  const [inviteError, setInviteError] = useState("")
  const [copied, setCopied] = useState(false)

  const load = useCallback(async () => {
    const res = await api("", "GET")
    if (res.status === 401) return onSignedOut()
    setLoadError(res.error)
    if (res.ok) setSettings(res.data as Settings)
  }, [onSignedOut])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request returns
    load()
    // Someone may have joined through a Telegram invite while this tab was in the background
    window.addEventListener("focus", load)
    return () => window.removeEventListener("focus", load)
  }, [load])

  async function addEmail(e: React.FormEvent) {
    e.preventDefault()
    setAdding(true)
    setAddError("")
    const res = await api("", "POST", { name, email, detail })
    if (res.ok) {
      setName("")
      setEmail("")
      await load()
    } else setAddError(res.error)
    setAdding(false)
  }

  async function createInvite() {
    setInviting(true)
    setInviteError("")
    setCopied(false)
    const res = await api("/telegram-invite", "POST")
    setInvite(res.ok ? (res.data as { url: string; hours: number }) : null)
    setInviteError(res.error)
    setInviting(false)
  }

  if (!settings) {
    return (
      <div className="px-6 sm:px-10 lg:px-16 py-16 text-[13px]">
        {loadError ? (
          <div className="space-y-4">
            <p className="text-red-400">{loadError}</p>
            <button type="button" onClick={load} className={SECONDARY}>Try again</button>
          </div>
        ) : (
          <p className="text-white/60">Loading…</p>
        )}
      </div>
    )
  }

  return (
    <div className="px-6 sm:px-10 lg:px-16 py-10 grid lg:grid-cols-[3fr_2fr] gap-14 max-w-[1400px]">
      <section>
        <h2 className="font-display font-black uppercase text-2xl tracking-tight mb-2">Who gets new requests</h2>
        <p className="text-white/70 text-[13px] leading-relaxed mb-6 max-w-[52ch]">
          Everyone here is notified when a customer sends the contact form.
        </p>
        {loadError && <p className="text-red-400 text-[12px] mb-4">{loadError}</p>}
        <ul className="border-t border-white/10">
          <li className="py-5 border-b border-white/10">
            <p className="text-white text-[14px]">Sales inbox</p>
            <p className="text-white/60 text-[12px]">{settings.salesEmail} · Always on, full details</p>
          </li>
          {settings.recipients.map((r) => (
            <RecipientRow key={r.id} recipient={r} onChange={load} />
          ))}
        </ul>
      </section>

      <div className="space-y-12">
        {!settings.storage && (
          <p className="border border-white/20 p-5 text-[13px] leading-relaxed text-white/80">
            Private storage isn&apos;t connected yet, so people can&apos;t be added. Connect a Redis database to this
            project in Vercel under Storage, then redeploy.
          </p>
        )}

        <section>
          <h2 className="font-display font-black uppercase text-2xl tracking-tight mb-5">Add an email</h2>
          <form onSubmit={addEmail} className="space-y-4">
            <div>
              <label htmlFor="recipient-name" className={LABEL}>Name</label>
              <input id="recipient-name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className={FIELD} />
            </div>
            <div>
              <label htmlFor="recipient-email" className={LABEL}>Email</label>
              <input id="recipient-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={FIELD} />
            </div>
            <div>
              <label htmlFor="recipient-detail" className={LABEL}>What they get</label>
              <select id="recipient-detail" value={detail} onChange={(e) => setDetail(e.target.value as Detail)} className={`${FIELD} h-[46px]`}>
                <option value="full">Full details</option>
                <option value="summary">Short summary</option>
              </select>
            </div>
            {addError && <p role="alert" className="text-red-400 text-[12px]">{addError}</p>}
            <button type="submit" disabled={adding || !settings.storage} className={PRIMARY}>
              {adding ? "Adding…" : "Add email"}
            </button>
          </form>
        </section>

        <section>
          <h2 className="font-display font-black uppercase text-2xl tracking-tight mb-2">Add someone on Telegram</h2>
          <p className="text-white/70 text-[13px] leading-relaxed mb-5">
            {settings.telegram
              ? "Create a link and send it to one person. They open it on their phone and tap Start."
              : "Telegram isn't connected yet. Add TELEGRAM_BOT_TOKEN in Vercel, then redeploy."}
          </p>
          <button type="button" onClick={createInvite} disabled={inviting || !settings.telegram || !settings.storage} className={PRIMARY}>
            {inviting ? "Creating…" : invite ? "Create another link" : "Create invite link"}
          </button>
          {inviteError && <p role="alert" className="text-red-400 text-[12px] mt-3">{inviteError}</p>}
          {invite && (
            <div className="mt-5 space-y-3">
              <input aria-label="Telegram invite link" readOnly value={invite.url} onFocus={(e) => e.target.select()} className={FIELD} />
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  className={SECONDARY}
                  onClick={() => navigator.clipboard.writeText(invite.url).then(() => setCopied(true), () => setCopied(false))}
                >
                  {copied ? "Copied" : "Copy link"}
                </button>
                <button type="button" className={SECONDARY} onClick={load}>Refresh list</button>
              </div>
              <p className="text-white/60 text-[12px]">Works once, for {invite.hours} hours.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
