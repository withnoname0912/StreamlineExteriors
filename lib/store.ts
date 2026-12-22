/**
 * Private key-value store (Upstash Redis over its REST API).
 * Holds data that must never go into this public repo, such as who gets notified.
 * Local dev without a database falls back to memory.
 */

const TIMEOUT_MS = 3000

function config() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN
  return url && token ? { url, token } : null
}

const isDev = process.env.NODE_ENV !== "production"

export function storeConfigured(): boolean {
  return isDev || config() !== null
}

type Memory = { hashes: Map<string, Map<string, string>>; values: Map<string, { value: string; expires: number }> }
const globalStore = globalThis as typeof globalThis & { __devStore?: Memory }
const memory: Memory = (globalStore.__devStore ??= { hashes: new Map(), values: new Map() })

async function command<T>(...args: (string | number)[]): Promise<T> {
  const cfg = config()
  if (!cfg) throw new Error("Private storage is not configured")
  const res = await fetch(cfg.url, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  const data = await res.json()
  if (!res.ok || data.error) throw new Error(`Storage responded ${res.status}: ${data.error ?? "unknown error"}`)
  return data.result as T
}

const memoryOnly = () => isDev && !config()

export async function hashValues(key: string): Promise<string[]> {
  if (memoryOnly()) return [...(memory.hashes.get(key)?.values() ?? [])]
  return command<string[]>("HVALS", key)
}

export async function hashSet(key: string, field: string, value: string): Promise<void> {
  if (memoryOnly()) {
    if (!memory.hashes.has(key)) memory.hashes.set(key, new Map())
    memory.hashes.get(key)!.set(field, value)
    return
  }
  await command("HSET", key, field, value)
}

export async function hashDelete(key: string, field: string): Promise<boolean> {
  if (memoryOnly()) return memory.hashes.get(key)?.delete(field) ?? false
  return (await command<number>("HDEL", key, field)) > 0
}

export async function setWithExpiry(key: string, value: string, seconds: number): Promise<void> {
  if (memoryOnly()) {
    memory.values.set(key, { value, expires: Date.now() + seconds * 1000 })
    return
  }
  await command("SET", key, value, "EX", seconds)
}

/** Reads a value and deletes it, so it can only be used once. */
export async function take(key: string): Promise<string | null> {
  if (memoryOnly()) {
    const entry = memory.values.get(key)
    memory.values.delete(key)
    return entry && entry.expires > Date.now() ? entry.value : null
  }
  return command<string | null>("GETDEL", key)
}

/** Counts attempts inside a fixed window and returns the count so far. */
export async function countInWindow(key: string, seconds: number): Promise<number> {
  if (config()) {
    try {
      // Create the counter with its expiry first, so it can never get stuck without one
      await command("SET", key, 0, "EX", seconds, "NX")
      return await command<number>("INCR", key)
    } catch (err) {
      console.error("Rate limit storage failed, using memory:", err)
    }
  }
  const entry = memory.values.get(key)
  const live = entry && entry.expires > Date.now() ? entry : { value: "0", expires: Date.now() + seconds * 1000 }
  live.value = String(Number(live.value) + 1)
  memory.values.set(key, live)
  return Number(live.value)
}
