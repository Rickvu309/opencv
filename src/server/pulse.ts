import { type SQL, sql } from "drizzle-orm"
import { UserId } from "../domain/ids.ts"
import type { Database } from "./db/client.ts"

export const PULSE_CHANNEL = "opencv_pulse"

/** A pointer, never data: a subscriber re-reads Postgres when it hears one. */
export type Pulse =
  | { readonly kind: "clock"; readonly version: number }
  | { readonly kind: "run"; readonly runId: string; readonly seq: number }

/**
 * The statement that sends a pulse. Run inside the writer's transaction, it reaches every
 * replica when that transaction commits, and never if it rolls back.
 */
export function pulseNotify(userId: UserId, pulse: Pulse): SQL {
  const payload = JSON.stringify({ userId, ...pulse })
  return sql`select pg_notify(${PULSE_CHANNEL}, ${payload})`
}

export type PulseListener = (pulse: Pulse) => void

export type PulseHub = {
  subscribe(userId: UserId, listener: PulseListener): () => void
  close(): Promise<void>
}

/** One LISTEN connection per replica, fanned out in memory to that replica's open streams. */
export async function startPulseHub(database: Pick<Database, "listen">): Promise<PulseHub> {
  const listeners = new Map<string, Set<PulseListener>>()
  const stop = await database.listen(PULSE_CHANNEL, (payload) => {
    const parsed = parse(payload)
    if (!parsed) return
    for (const listener of listeners.get(parsed.userId) ?? []) listener(parsed.pulse)
  })
  return {
    subscribe(userId, listener) {
      const set = listeners.get(userId) ?? new Set()
      set.add(listener)
      listeners.set(userId, set)
      return () => {
        set.delete(listener)
        if (set.size === 0 && listeners.get(userId) === set) listeners.delete(userId)
      }
    },
    close: stop,
  }
}

function parse(payload: string): { userId: UserId; pulse: Pulse } | null {
  try {
    const value = JSON.parse(payload) as {
      userId?: unknown
      kind?: unknown
      version?: unknown
      runId?: unknown
      seq?: unknown
    }
    const userId = UserId.safeParse(value.userId)
    if (!userId.success) return null
    if (value.kind === "clock" && typeof value.version === "number") {
      return { userId: userId.data, pulse: { kind: "clock", version: value.version } }
    }
    if (value.kind === "run" && typeof value.runId === "string" && typeof value.seq === "number") {
      return { userId: userId.data, pulse: { kind: "run", runId: value.runId, seq: value.seq } }
    }
    return null
  } catch {
    return null
  }
}
