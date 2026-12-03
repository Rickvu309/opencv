import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Hono } from "hono"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import type { StoredEvent } from "../../domain/coach/events.ts"
import { UserId } from "../../domain/ids.ts"
import { type Database, openDatabase } from "../db/client.ts"
import { type PulseHub, startPulseHub } from "../pulse.ts"
import { COACH_SEND_RATE } from "../rate-limit.ts"
import { MAX_FILE_BYTES, diskStore } from "./attachments.ts"
import { fakeClient } from "./fake.ts"
import { coachRoutes } from "./http.ts"
import { buildCatalog } from "./tools.ts"

let database: Database
let pulses: PulseHub
const linh = UserId.parse(crypto.randomUUID())

beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
  pulses = await startPulseHub(database)
})
afterAll(async () => {
  await pulses.close()
  await database.close()
})

const app = () =>
  coachRoutes(
    {
      db: database.db,
      pulses,
      identify: () => linh,
      model: fakeClient(undefined, { speed: 0.05 }),
      catalog: buildCatalog(),
      store: diskStore(mkdtempSync(join(tmpdir(), "coach-http-"))),
    },
    { devRoutes: true },
  )

async function events(res: Response): Promise<StoredEvent[]> {
  const body = await res.text()
  return body
    .split("\n")
    .filter((line) => line.startsWith("data: "))
    .map((line) => JSON.parse(line.slice(6)) as StoredEvent)
}

describe("Coach HTTP", () => {
  it("streams a run, then replays only what came after Last-Event-ID", async () => {
    const api = app()
    const chatId = crypto.randomUUID()
    const sent = await api.request(`/coach/chats/${chatId}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messageId: crypto.randomUUID(), text: "Viết CV cho tôi." }),
    })
    const { kind, runId } = (await sent.json()) as { kind: string; runId: string }
    expect(kind).toBe("started")

    const all = await events(await api.request(`/coach/runs/${runId}/events`))
    expect(all.map((e) => e.seq)).toEqual(all.map((_, i) => i))
    expect(all.at(-1)?.event).toMatchObject({ t: "done", reason: "finished" })
    const reply = all.flatMap((e) => (e.event.t === "text" ? [e.event.delta] : [])).join("")
    expect(reply.startsWith("Mình gợi ý")).toBe(true)
    expect(reply).toBe(reply.normalize("NFC"))

    const rest = await events(
      await api.request(`/coach/runs/${runId}/events`, { headers: { "last-event-id": "1" } }),
    )
    expect(rest.map((e) => e.seq)).toEqual(all.slice(2).map((e) => e.seq))

    const chat = (await (await api.request(`/coach/chats/${chatId}`)).json()) as {
      items: { run: { status: string } }[]
    }
    expect(chat.items.map((i) => i.run.status)).toEqual(["done"])
  })

  it("answers 429 with the reset time at the Weekly limit", async () => {
    const api = app()
    await api.request("/dev/coach/usage", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ costMicros: 500_000 }),
    })
    const usage = (await (await api.request("/coach/usage")).json()) as { percent: number }
    expect(usage.percent).toBe(100)
    const res = await api.request(`/coach/chats/${crypto.randomUUID()}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messageId: crypto.randomUUID(), text: "Plan my week." }),
    })
    expect(res.status).toBe(429)
    expect(await res.json()).toMatchObject({ kind: "limit_reached" })
  })

  it("answers too_fast past the send rate, even at the Weekly limit", async () => {
    const api = app()
    const send = () =>
      api.request(`/coach/chats/${crypto.randomUUID()}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messageId: crypto.randomUUID(), text: "Review my CV." }),
      })
    for (let i = 0; i < COACH_SEND_RATE.max; i++) expect((await send()).status).not.toBe(500)
    const refused = await send()
    expect(refused.status).toBe(429)
    expect(await refused.json()).toMatchObject({
      kind: "too_fast",
      retryAfterMs: expect.any(Number),
    })
  })

  it("keeps /health under 100 ms while it reads the pages of a crafted PDF", async () => {
    const server = new Hono().get("/health", (c) => c.text("ok")).route("/", app())
    const form = new FormData()
    const crafted = `%PDF-1.4\n${"/Type /Pages ".repeat(31_507)}`
    form.set("file", new File([crafted], "crafted.pdf", { type: "application/pdf" }))
    let done = false
    const upload = Promise.resolve(server.request("/coach/files", { method: "POST", body: form }))
    void upload.finally(() => {
      done = true
    })
    // Each check is due 10 ms after the last answer, so a stalled event loop shows as lateness.
    const health: number[] = []
    while (!done) {
      const due = performance.now() + 10
      await new Promise((resolve) => setTimeout(resolve, 10))
      expect((await server.request("/health")).status).toBe(200)
      health.push(performance.now() - due)
    }
    const res = await upload
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ mediaType: "application/pdf", pages: null })
    expect(Math.max(...health)).toBeLessThan(100)
  })

  it("refuses a 150 MB chunked upload with 413 once it passes the limit", async () => {
    const total = 150 * 1024 * 1024
    const chunk = new Uint8Array(64 * 1024).fill(97)
    const head = new TextEncoder().encode(
      '--b\r\nContent-Disposition: form-data; name="file"; filename="big.pdf"\r\nContent-Type: application/pdf\r\n\r\n',
    )
    let pulled = 0
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (pulled >= total) return controller.close()
        const next = pulled === 0 ? head : chunk
        pulled += next.byteLength
        controller.enqueue(next)
      },
    })
    const rss = process.memoryUsage().rss
    const res = await app().request("/coach/files", {
      method: "POST",
      headers: { "content-type": "multipart/form-data; boundary=b" },
      body,
      duplex: "half",
    } as RequestInit)
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ code: "too_large" })
    expect(pulled).toBeLessThan(MAX_FILE_BYTES + 64 * 1024 + 2 * chunk.byteLength)
    expect(process.memoryUsage().rss - rss).toBeLessThan(50 * 1024 * 1024)
  })
})
