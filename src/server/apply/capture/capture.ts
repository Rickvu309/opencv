import { Hono } from "hono"
import { bodyLimit } from "hono/body-limit"
import { z } from "zod"
import type { StageId } from "../../../domain/apply/stages.ts"
import { type UserId, uuidV5 } from "../../../domain/ids.ts"
import { type Instant, LocalDate, systemClock } from "../../../domain/time.ts"
import type { ModelClient } from "../../coach/anthropic.ts"
import { meteredCall } from "../../coach/ledger.ts"
import type { Db } from "../../db/client.ts"
import { userRead } from "../../db/user-tx.ts"
import type { ApiDeps } from "../../registry/http.ts"
import { findByKey } from "../jobs.ts"
import { SITES, parseJobLink } from "./canonical.ts"
import { CAPTURE_MAX_TOKENS, CAPTURE_MODEL, extractJobFields } from "./extract.ts"
import { type Fetched, guardedFetch } from "./fetch.ts"
import { htmlToText, readJobPosting } from "./jsonld.ts"

/** What `POST /api/apply/capture` takes: a link, pasted text, or both. */
export const CaptureInput = z
  .strictObject({
    /** One id per capture attempt. A retried request records its model call once. */
    captureId: z.uuid(),
    link: z.string().max(2048).optional(),
    text: z.string().max(60_000).optional(),
  })
  .refine((v) => Boolean(v.link?.trim() || v.text?.trim()), { message: "A link or the job text" })
export type CaptureInput = z.infer<typeof CaptureInput>

export type CapturedFields = {
  readonly role: string | null
  readonly company: string | null
  readonly deadline: LocalDate | null
}

export type Capture =
  /** W5.10: the link is already on the board. Nothing was fetched. */
  | {
      readonly status: "duplicate"
      readonly job: {
        readonly id: string
        readonly number: number
        readonly role: string
        readonly company: string
        readonly stage: StageId
      }
    }
  /** Reading the post needs the model, and the person is at their Weekly limit. */
  | { readonly status: "limit_reached"; readonly resetsAt: Instant; readonly reached: boolean }
  /** The page cannot be read from the server, so "Paste the job text" opens. */
  | { readonly status: "needs_text"; readonly link: string | null; readonly reason: NeedsText }
  | {
      readonly status: "filled"
      readonly link: string | null
      readonly source: "jsonld" | "model"
      readonly fields: CapturedFields
    }

export type NeedsText = "not_a_link" | "site_blocks_fetch" | "fetch_failed" | "unreadable"

export type CaptureDeps = {
  readonly db: Db
  readonly model: ModelClient
  readonly fetchPage?: (link: string) => Promise<Fetched>
}

/** A page with less readable text than this is a client-rendered shell, not a job post. */
const MIN_PAGE_TEXT = 400
const NONE: CapturedFields = { role: null, company: null, deadline: null }

/**
 * `job.capture`: the duplicate key, then the duplicate check, then the guarded fetch, then
 * JSON-LD, then Claude Haiku 5.5 with quoted evidence. Pasted text skips the fetch. It writes
 * no job; the person checks the fields and presses Add job.
 */
export async function captureJob(
  deps: CaptureDeps,
  userId: UserId,
  input: CaptureInput,
): Promise<Capture> {
  const rawLink = input.link?.trim()
  const parsed = rawLink ? parseJobLink(rawLink) : null
  const text = input.text?.trim()
  if (rawLink && !parsed && !text) return { status: "needs_text", link: null, reason: "not_a_link" }
  const link = parsed?.url ?? null

  if (parsed) {
    const existing = await findByKey(userRead(deps.db, userId), parsed.key)
    if (existing) return { status: "duplicate", job: existing }
  }

  if (text) return fromText(deps, userId, input.captureId, link, text)
  if (!parsed) return { status: "needs_text", link: null, reason: "not_a_link" }
  if (parsed.site && !SITES[parsed.site].fetch) {
    return { status: "needs_text", link, reason: "site_blocks_fetch" }
  }

  const page = await (deps.fetchPage ?? guardedFetch)(parsed.url)
  if (!page.ok) return { status: "needs_text", link, reason: "fetch_failed" }

  const posting = readJobPosting(page.html)
  if (posting?.role) {
    const { role, company, deadline } = posting
    return { status: "filled", link, source: "jsonld", fields: { role, company, deadline } }
  }
  const pageText = posting?.text || htmlToText(page.html)
  if (pageText.length < MIN_PAGE_TEXT) return { status: "needs_text", link, reason: "unreadable" }
  const filled = await fromText(deps, userId, input.captureId, link, pageText)
  return filled.status === "filled" && !filled.fields.role
    ? { status: "needs_text", link, reason: "unreadable" }
    : filled
}

const StoredFields = z.object({
  role: z.string().nullable(),
  company: z.string().nullable(),
  deadline: LocalDate.nullable(),
})

async function fromText(
  deps: CaptureDeps,
  userId: UserId,
  captureId: string,
  link: string | null,
  text: string,
): Promise<Capture> {
  const call = await meteredCall(
    deps.db,
    {
      id: uuidV5(`usage:${userId}:capture:${captureId}`),
      userId,
      purpose: "capture",
      now: systemClock().now,
      cost: { model: CAPTURE_MODEL, input: text, maxTokens: CAPTURE_MAX_TOKENS },
    },
    async (grant) => {
      const { fields, reply } = await extractJobFields(deps.model, text, grant.maxTokens)
      return {
        model: reply.model,
        usage: reply.usage,
        value: reply.ok ? fields : NONE,
        stoppedAtMaxTokens: !reply.ok && reply.reason === "max_tokens",
      }
    },
    (stored) => StoredFields.safeParse(stored).data ?? null,
  )
  if (call.kind === "limit_reached") {
    return { status: "limit_reached", resetsAt: call.resetsAt, reached: call.reached }
  }
  // A post too long for one per-run ceiling fills nothing, like one the model can't read.
  if (call.kind === "too_large") return { status: "filled", link, source: "model", fields: NONE }
  return { status: "filled", link, source: "model", fields: call.value }
}

/** Captures per person in a window. Each can cost a model call. */
const RATE = { max: 30, windowMs: 10 * 60_000 }

function rateLimiter() {
  const seen = new Map<UserId, number[]>()
  return (userId: UserId, now: number): number | null => {
    const recent = (seen.get(userId) ?? []).filter((t) => now - t < RATE.windowMs)
    if (recent.length >= RATE.max) {
      seen.set(userId, recent)
      return (recent[0] ?? now) + RATE.windowMs
    }
    seen.set(userId, [...recent, now])
    return null
  }
}

export function captureRoutes(deps: ApiDeps & { readonly model: ModelClient }): Hono {
  const api = new Hono()
  const limited = rateLimiter()
  api.post(
    "/apply/capture",
    bodyLimit({ maxSize: 256 * 1024, onError: (c) => c.json({ code: "too_large" }, 413) }),
    async (c) => {
      const userId = await deps.identify(c.req.raw)
      if (!userId) return c.json({ code: "unauthenticated" }, 401)
      const body = CaptureInput.safeParse(await c.req.json().catch(() => null))
      if (!body.success) {
        const issue = body.error.issues[0]
        return c.json(
          { code: "schema", path: (issue?.path ?? []).join("."), message: issue?.message ?? "" },
          400,
        )
      }
      const resetsAt = limited(userId, Date.now())
      if (resetsAt) {
        // Too many captures in a short time, not the Weekly limit.
        return c.json({ code: "rate_limited", retryAt: new Date(resetsAt).toISOString() }, 429)
      }
      const captured = await captureJob(deps, userId, body.data)
      if (captured.status === "limit_reached") {
        return c.json(
          { code: "limit_reached", resetsAt: captured.resetsAt, reached: captured.reached },
          429,
        )
      }
      return c.json(captured)
    },
  )
  return api
}
