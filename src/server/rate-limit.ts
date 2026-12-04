import type { MiddlewareHandler } from "hono"

/**
 * At most `max` events per key in any `windowMs`. Returns null when the event is allowed and
 * recorded, else the time it next would be. Counts live in this replica's memory, so with N
 * replicas a key can reach N times `max` (docs/runbook.md, Services). Keys with no event in the
 * last window are dropped once per window, so one-off addresses don't pile up.
 */
export function slidingWindow(rule: { readonly max: number; readonly windowMs: number }) {
  const seen = new Map<string, number[]>()
  let swept = Number.NEGATIVE_INFINITY
  const check = (key: string, now: number): number | null => {
    if (now - swept >= rule.windowMs) {
      for (const [k, times] of seen) if (now - (times.at(-1) ?? 0) >= rule.windowMs) seen.delete(k)
      swept = now
    }
    const recent = (seen.get(key) ?? []).filter((t) => now - t < rule.windowMs)
    if (recent.length >= rule.max) {
      seen.set(key, recent)
      return (recent[0] ?? now) + rule.windowMs
    }
    seen.set(key, [...recent, now])
    return null
  }
  return Object.assign(check, { keys: () => seen.size })
}

/** Login code checks per client address. Each code already locks after three wrong tries. */
export const VERIFY_RATE = { max: 30, windowMs: 10 * 60_000 }
/** Job captures per person. Each can cost a model call. */
export const CAPTURE_RATE = { max: 30, windowMs: 10 * 60_000 }
/** Coach sends per person, well above anyone typing and below a script. */
export const COACH_SEND_RATE = { max: 8, windowMs: 60_000 }

/**
 * Runs at most `slots` requests at once on this replica and queues up to `waiting` more, so a
 * burst of multipart uploads can't hold the event loop. Past that it answers 429 `too_fast`.
 */
export function concurrencyLimit(slots: number, waiting: number): MiddlewareHandler {
  let running = 0
  const queue: (() => void)[] = []
  return async (c, next) => {
    if (running >= slots) {
      if (queue.length >= waiting) return c.json({ code: "too_fast", retryAfterMs: 1_000 }, 429)
      await new Promise<void>((resolve) => queue.push(resolve))
    }
    running++
    try {
      await next()
    } finally {
      running--
      queue.shift()?.()
    }
  }
}

/** Upload slots per replica, shared by every multipart route. */
export const uploads = concurrencyLimit(4, 32)
