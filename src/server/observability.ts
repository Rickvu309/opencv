import { createHash, randomUUID } from "node:crypto"
import type { Hono } from "hono"
import type { ModelClient, ModelUsage } from "./coach/anthropic.ts"

/**
 * Errors to Sentry, product events to PostHog EU and model-call metadata to Langfuse, each over
 * its HTTP API and each off until its keys are set. Nothing leaves before `scrub`: no email,
 * name, phone, code, cookie or document text, and the person is a one-way hash of their id.
 */
export type ObservabilityEnv = {
  readonly SENTRY_DSN?: string
  readonly POSTHOG_KEY?: string
  readonly POSTHOG_HOST?: string
  readonly LANGFUSE_PUBLIC_KEY?: string
  readonly LANGFUSE_SECRET_KEY?: string
  readonly LANGFUSE_HOST?: string
  readonly DEPLOY_ENV: string
  readonly RELEASE?: string
}

export type Observability = {
  captureException(error: unknown, context?: Readonly<Record<string, string>>): void
  track(userId: string, event: string, properties?: Readonly<Record<string, unknown>>): void
  /** Wraps a model client so each call sends its model, token counts and timing, never its text. */
  observeModel(model: ModelClient): ModelClient
  /** PostHog's browser endpoints under our own origin, since PostHog has no Asia region. */
  proxy(app: Hono): void
  flush(): Promise<void>
}

/**
 * Words that mark a personal or secret field. A key matches by whole words, split at camelCase,
 * `_` and `-`, so `user_name` and `ipAddress` are scrubbed but a stack frame's `filename` is not.
 */
const SECRET_WORDS = new Set(
  "email mail name username firstname lastname fullname displayname phone address ip cookie authorization token secret password code otp text content body prompt message title query".split(
    " ",
  ),
)
const keyWords = (key: string) =>
  key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
const isSecretKey = (key: string) => keyWords(key).some((word) => SECRET_WORDS.has(word))
const EMAIL = /[^\s@<>()"']+@[^\s@<>()"']+\.[a-z]{2,}/gi
const PHONE = /(?<!\d)(?:\+?84|0)(?:[\s.-]?\d){8,10}(?!\d)/g

/** A copy with every personal field redacted and every email or Vietnamese phone masked. */
export function scrub(value: unknown, key = ""): unknown {
  if (key && isSecretKey(key)) {
    return value === null || value === undefined ? value : "[scrubbed]"
  }
  if (typeof value === "string") return value.replace(EMAIL, "[email]").replace(PHONE, "[phone]")
  if (Array.isArray(value)) return value.map((item) => scrub(item))
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scrub(v, k)]))
  }
  return value
}

/** The person as analytics sees them: stable per person, never reversible to their id. */
export const anonymousId = (userId: string) =>
  createHash("sha256").update(`opencv:${userId}`).digest("hex").slice(0, 32)

type Sentry = { readonly url: string; readonly dsn: string }

function sentryFrom(dsn: string | undefined): Sentry | null {
  if (!dsn) return null
  const parsed = new URL(dsn)
  const project = parsed.pathname.replace(/^\//, "")
  return { dsn, url: `${parsed.protocol}//${parsed.host}/api/${project}/envelope/` }
}

export function createObservability(
  env: ObservabilityEnv,
  send: typeof fetch = fetch,
): Observability {
  const sentry = sentryFrom(env.SENTRY_DSN)
  const posthogHost = env.POSTHOG_HOST ?? "https://eu.i.posthog.com"
  const langfuse =
    env.LANGFUSE_PUBLIC_KEY && env.LANGFUSE_SECRET_KEY
      ? {
          url: `${env.LANGFUSE_HOST ?? "https://cloud.langfuse.com"}/api/public/ingestion`,
          auth: `Basic ${Buffer.from(`${env.LANGFUSE_PUBLIC_KEY}:${env.LANGFUSE_SECRET_KEY}`).toString("base64")}`,
        }
      : null
  const pending = new Set<Promise<unknown>>()
  const post = (url: string, body: string, headers: Record<string, string>) => {
    const sent = send(url, { method: "POST", headers, body })
      .catch(() => undefined)
      .finally(() => pending.delete(sent))
    pending.add(sent)
  }

  function captureException(error: unknown, context: Readonly<Record<string, string>> = {}) {
    if (!sentry) return
    const eventId = randomUUID().replaceAll("-", "")
    const err = error instanceof Error ? error : new Error(String(error))
    const event = scrub({
      event_id: eventId,
      timestamp: Date.now() / 1000,
      platform: "node",
      level: "error",
      environment: env.DEPLOY_ENV,
      release: env.RELEASE,
      tags: context,
      exception: {
        values: [
          {
            type: err.name,
            // A failed query's message carries its parameters, so only the cause code is sent.
            value: causeCode(err) ?? err.name,
            stacktrace: { frames: stackFrames(err.stack) },
          },
        ],
      },
    })
    const envelope = [
      JSON.stringify({ event_id: eventId, sent_at: new Date().toISOString(), dsn: sentry.dsn }),
      JSON.stringify({ type: "event" }),
      JSON.stringify(event),
    ].join("\n")
    post(sentry.url, envelope, { "content-type": "application/x-sentry-envelope" })
  }

  function track(
    userId: string,
    event: string,
    properties: Readonly<Record<string, unknown>> = {},
  ) {
    if (!env.POSTHOG_KEY) return
    const body = {
      api_key: env.POSTHOG_KEY,
      event,
      distinct_id: anonymousId(userId),
      properties: { ...(scrub(properties) as object), environment: env.DEPLOY_ENV },
      timestamp: new Date().toISOString(),
    }
    post(`${posthogHost}/i/v0/e/`, JSON.stringify(body), { "content-type": "application/json" })
  }

  function generation(name: string, model: string, usage: ModelUsage | null, startedAt: Date) {
    if (!langfuse) return
    const id = randomUUID()
    const body = {
      batch: [
        {
          id: randomUUID(),
          type: "generation-create",
          timestamp: new Date().toISOString(),
          body: {
            id,
            traceId: id,
            name,
            model,
            startTime: startedAt.toISOString(),
            endTime: new Date().toISOString(),
            usage: usage ? { input: usage.inputTokens, output: usage.outputTokens } : undefined,
            metadata: { environment: env.DEPLOY_ENV },
          },
        },
      ],
    }
    post(langfuse.url, JSON.stringify(body), {
      "content-type": "application/json",
      authorization: langfuse.auth,
    })
  }

  return {
    captureException,
    track,
    observeModel(model) {
      if (!langfuse) return model
      return {
        runtime: model.runtime,
        async structured(call) {
          const startedAt = new Date()
          const reply = await model.structured(call)
          generation(call.purpose, reply.model, reply.usage, startedAt)
          return reply
        },
        async coachTurn(call) {
          const startedAt = new Date()
          const turn = await model.coachTurn(call)
          generation("coach", call.model, turn.usage, startedAt)
          return turn
        },
      }
    },
    proxy(app) {
      if (!env.POSTHOG_KEY) return
      app.all("/ingest/*", async (c) => {
        const url = new URL(c.req.url)
        const upstream = `${posthogHost}${url.pathname.slice("/ingest".length)}${url.search}`
        const res = await send(upstream, {
          method: c.req.method,
          headers: { "content-type": c.req.header("content-type") ?? "application/json" },
          body: ["GET", "HEAD"].includes(c.req.method) ? undefined : await c.req.arrayBuffer(),
        })
        return new Response(res.body, { status: res.status, headers: res.headers })
      })
    },
    async flush() {
      await Promise.all(pending)
    },
  }
}

function causeCode(error: Error): string | null {
  const code = (error.cause as { code?: unknown } | undefined)?.code
  return typeof code === "string" ? code : null
}

/** File, function and line only. Frames carry no variables, so no user content. */
function stackFrames(stack: string | undefined) {
  return (stack ?? "")
    .split("\n")
    .slice(1)
    .map((line) => /at (?:(.+?) )?\(?(.+?):(\d+):\d+\)?$/.exec(line.trim()))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => ({ function: m[1] ?? "?", filename: m[2], lineno: Number(m[3]) }))
    .reverse()
}
