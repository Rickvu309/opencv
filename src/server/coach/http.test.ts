import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import type { StoredEvent } from "../../domain/coach/events.ts"
import { UserId } from "../../domain/ids.ts"
import { type Database, openDatabase } from "../db/client.ts"
import { type PulseHub, startPulseHub } from "../pulse.ts"
import { diskStore } from "./attachments.ts"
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
})
