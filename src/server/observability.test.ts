import { type Server, createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createApp } from "./app.ts"
import { anonymousId, createObservability, scrub } from "./observability.ts"

// A local stand-in for Sentry, PostHog and Langfuse: it records every request body it gets.
let receiver: Server
let origin = ""
const received: { path: string; body: string }[] = []
beforeAll(async () => {
  receiver = createServer((req, res) => {
    let body = ""
    req.on("data", (chunk) => {
      body += chunk
    })
    req.on("end", () => {
      received.push({ path: req.url ?? "", body })
      res.end("{}")
    })
  })
  await new Promise<void>((resolve) => receiver.listen(0, "127.0.0.1", resolve))
  origin = `http://127.0.0.1:${(receiver.address() as AddressInfo).port}`
})
afterAll(() => new Promise((resolve) => receiver.close(resolve)))

const PERSONAL = /linh|nguy|example\.test|0912|345 678/i

describe("observability", () => {
  it("sends a thrown error to Sentry as an envelope with no email, name or phone", async () => {
    const observability = createObservability({
      SENTRY_DSN: `${origin.replace("//", "//publickey@")}/42`,
      DEPLOY_ENV: "test",
    })
    const app = createApp({
      web: { shell: async () => "", assets: (_c, next) => next() },
      seedRoutes: true,
      observability,
    })
    expect((await app.request("/api/dev/throw", { method: "POST" })).status).toBe(500)
    await observability.flush()

    const envelope = received.find((r) => r.path === "/api/42/envelope/")
    expect(envelope).toBeDefined()
    const [header, item, event] = (envelope?.body ?? "").split("\n").map((l) => JSON.parse(l))
    expect(header.event_id).toBe(event.event_id)
    expect(item).toEqual({ type: "event" })
    expect(event.exception.values[0].type).toBe("Error")
    expect(event.tags).toMatchObject({ method: "POST", route: "/api/dev/throw" })
    expect(envelope?.body).not.toMatch(PERSONAL)
  })

  it("sends nothing when no key is set", async () => {
    const before = received.length
    const observability = createObservability({ DEPLOY_ENV: "test" })
    observability.captureException(new Error("x"))
    observability.track("u1", "command")
    await observability.flush()
    expect(received.length).toBe(before)
  })

  it("forwards nothing from /ingest, since no browser SDK sends to PostHog", async () => {
    const observability = createObservability({
      POSTHOG_KEY: "phc_test",
      POSTHOG_HOST: origin,
      DEPLOY_ENV: "test",
    })
    const app = createApp({
      web: { shell: async () => "", assets: (_c, next) => next() },
      observability,
    })
    const before = received.length
    expect((await app.request("/ingest/e/", { method: "POST", body: "{}" })).status).toBe(404)
    await observability.flush()
    expect(received.length).toBe(before)
  })

  it("tracks a hashed person and scrubbed properties to PostHog", async () => {
    const observability = createObservability({
      POSTHOG_KEY: "phc_test",
      POSTHOG_HOST: origin,
      DEPLOY_ENV: "test",
    })
    observability.track("1f2e3d4c-5b6a-4987-8a6b-5c4d3e2f1a0b", "command", {
      command: "job.add",
      email: "linh.nguyen@example.test",
      note: "call 0912 345 678",
    })
    await observability.flush()
    const event = JSON.parse(received.findLast((r) => r.path === "/i/v0/e/")?.body ?? "{}")
    expect(event.distinct_id).toBe(anonymousId("1f2e3d4c-5b6a-4987-8a6b-5c4d3e2f1a0b"))
    expect(event.properties.command).toBe("job.add")
    expect(JSON.stringify(event)).not.toMatch(PERSONAL)
  })

  it("scrubs personal fields and masks emails and phones anywhere", () => {
    expect(
      scrub({
        name: "Linh",
        user_name: "Linh",
        ipAddress: "203.0.113.9",
        "e-mail": "a@b.vn",
        nested: [{ text: "CV body" }],
        note: "mail a@b.vn or +84 912 345 678",
      }),
    ).toEqual({
      name: "[scrubbed]",
      user_name: "[scrubbed]",
      ipAddress: "[scrubbed]",
      "e-mail": "[scrubbed]",
      nested: [{ text: "[scrubbed]" }],
      note: "mail [email] or [phone]",
    })
  })

  it("keeps stack frame file names, which only look like a name field", () => {
    const frame = { function: "checkCode", filename: "/app/src/server/auth.ts", lineno: 292 }
    expect(scrub({ frames: [frame], type: "Error", event_id: "e1", platform: "node" })).toEqual({
      frames: [frame],
      type: "Error",
      event_id: "e1",
      platform: "node",
    })
  })
})
