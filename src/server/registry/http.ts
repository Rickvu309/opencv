import { Hono } from "hono"
import type { Context } from "hono"
import { bodyLimit } from "hono/body-limit"
import { streamSSE } from "hono/streaming"
import { type UserId, stableStringify } from "../../domain/ids.ts"
import type { Refusal } from "../../domain/result.ts"
import { systemClock } from "../../domain/time.ts"
import type { Db } from "../db/client.ts"
import type { PulseHub } from "../pulse.ts"
import { dispatch, dispatchRead } from "./dispatch.ts"

export type ApiDeps = {
  db: Db
  pulses: PulseHub
  /** The person behind a request, from the session cookie, or null. */
  identify(request: Request): UserId | null | Promise<UserId | null>
  /** A product event, scrubbed and sent to PostHog when it is configured. */
  track?(userId: UserId, event: string, properties?: Record<string, unknown>): void
}

const STATUS: Record<Refusal["code"], 400 | 403 | 404 | 409 | 422 | 429> = {
  not_found: 404,
  forbidden: 403,
  out_of_date: 409,
  changed_since: 409,
  idempotency_mismatch: 422,
  duplicate: 409,
  limit_reached: 429,
  too_fast: 429,
  composing_hold: 409,
  schema: 400,
  not_nfc: 400,
}

const TICK_MS = 15_000
const MAX_BODY_BYTES = 256 * 1024

export function registryRoutes(deps: ApiDeps): Hono {
  const api = new Hono()
  const limit = bodyLimit({
    maxSize: MAX_BODY_BYTES,
    onError: (c) => c.json({ code: "too_large" }, 413),
  })

  api.post("/commands/:name", limit, async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return unauthenticated(c)
    const body = await readJson(c)
    if (body === NOT_JSON) return refuse(c, notJson)
    const res = await dispatch(
      deps.db,
      c.req.param("name"),
      body,
      { kind: "person", userId },
      systemClock(),
    )
    if (!res.ok) return refuse(c, res.error)
    if (res.value.replayed) c.header("x-replayed", "true")
    else deps.track?.(userId, "command", { command: c.req.param("name") })
    // Postgres reorders jsonb keys, so both answers are serialized with sorted keys to match byte for byte.
    return c.body(stableStringify(res.value.response), 200, { "content-type": "application/json" })
  })

  api.post("/reads/:name", limit, async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return unauthenticated(c)
    const body = await readJson(c)
    if (body === NOT_JSON) return refuse(c, notJson)
    const res = await dispatchRead(deps.db, c.req.param("name"), body, userId)
    return res.ok ? c.json(res.value) : refuse(c, res.error)
  })

  api.get("/pulse", async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return unauthenticated(c)
    return streamSSE(c, async (stream) => {
      const unsubscribe = deps.pulses.subscribe(userId, (pulse) => {
        if (pulse.kind !== "clock") return
        void stream.writeSSE({ event: "pulse", data: JSON.stringify(pulse) })
      })
      stream.onAbort(unsubscribe)
      while (!stream.aborted) {
        await stream.writeSSE({ event: "tick", data: "" })
        await stream.sleep(TICK_MS)
      }
    })
  })

  return api
}

const NOT_JSON = Symbol("not json")
const notJson: Refusal = { code: "schema", path: "", message: "The body is not JSON." }

async function readJson(c: Context): Promise<unknown> {
  try {
    return await c.req.json()
  } catch {
    return NOT_JSON
  }
}

function refuse(c: Context, refusal: Refusal) {
  return c.json(refusal, STATUS[refusal.code])
}

function unauthenticated(c: Context) {
  return c.json({ code: "unauthenticated" }, 401)
}
