import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { UserId } from "../../domain/ids.ts"
import { createApp } from "../app.ts"
import { type Database, openDatabase } from "../db/client.ts"
import { type PulseHub, startPulseHub } from "../pulse.ts"

let database: Database
let pulses: PulseHub
let app: ReturnType<typeof createApp>
const linh = "3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f"
const other = "4d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a"

beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
  pulses = await startPulseHub(database)
  app = createApp({
    web: { shell: async () => "", assets: (_c, next) => next() },
    api: {
      db: database.db,
      pulses,
      identify: (req) => {
        const parsed = UserId.safeParse(req.headers.get("x-test-person"))
        return parsed.success ? parsed.data : null
      },
    },
  })
})
afterAll(async () => {
  await pulses.close()
  await database.close()
})

const post = (path: string, body: unknown, user = linh) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", "x-test-person": user },
    body: typeof body === "string" ? body : JSON.stringify(body),
  })

describe("POST /api/commands/:name", () => {
  it("returns the same receipt for a replayed command id, and receipt.undo restores the note", async () => {
    const created = await (
      await post("/api/commands/note.set", {
        commandId: crypto.randomUUID(),
        input: { text: "old" },
      })
    ).json()
    const { noteId } = created.result

    const body = { commandId: crypto.randomUUID(), input: { noteId, text: "new" } }
    const first = await post("/api/commands/note.set", body)
    const second = await post("/api/commands/note.set", body)
    expect([first.status, second.status]).toEqual([200, 200])
    expect(second.headers.get("x-replayed")).toBe("true")
    const firstText = await first.text()
    expect(await second.text()).toBe(firstText)
    const firstBody = JSON.parse(firstText)

    const undo = await post("/api/commands/receipt.undo", {
      commandId: crypto.randomUUID(),
      input: { receiptId: firstBody.receiptId },
    })
    expect(undo.status).toBe(200)
    const read = await post("/api/reads/note.get", { input: { noteId } })
    expect(await read.json()).toMatchObject({ text: "old" })
  })

  it("answers 422 for a reused id with different input", async () => {
    const commandId = crypto.randomUUID()
    await post("/api/commands/note.set", { commandId, input: { text: "a" } })
    const res = await post("/api/commands/note.set", { commandId, input: { text: "b" } })
    expect(res.status).toBe(422)
    expect(await res.json()).toEqual({ code: "idempotency_mismatch" })
  })

  it("answers 400 with a field path for malformed JSON and bad input", async () => {
    const broken = await post("/api/commands/note.set", "{not json")
    expect(broken.status).toBe(400)
    expect(await broken.json()).toMatchObject({ code: "schema", path: "" })

    const bad = await post("/api/commands/note.set", {
      commandId: crypto.randomUUID(),
      input: { text: 1 },
    })
    expect(bad.status).toBe(400)
    expect(await bad.json()).toMatchObject({ code: "schema", path: "input.text" })
  })

  it("answers 401 without a person and 404 for an unknown command", async () => {
    const anon = await app.request("/api/commands/note.set", { method: "POST", body: "{}" })
    expect(anon.status).toBe(401)
    const unknown = await post("/api/commands/note.nope", {
      commandId: crypto.randomUUID(),
      input: {},
    })
    expect(unknown.status).toBe(404)
    expect((await app.request("/api/nope")).status).toBe(404)
  })

  it("refuses another person's command id on a create instead of failing", async () => {
    const commandId = crypto.randomUUID()
    const mine = await post("/api/commands/note.set", { commandId, input: { text: "mine" } })
    const { noteId } = (await mine.json()).result

    const theirs = await post(
      "/api/commands/note.set",
      { commandId, input: { text: "theirs" } },
      other,
    )
    expect(theirs.status).toBe(422)
    expect(await theirs.json()).toEqual({ code: "idempotency_mismatch" })
    const read = await post("/api/reads/note.get", { input: { noteId } })
    expect(await read.json()).toMatchObject({ text: "mine", version: 1 })
  })

  it("answers 413 for a body over the limit", async () => {
    const res = await post("/api/commands/note.set", {
      commandId: crypto.randomUUID(),
      input: { text: "x".repeat(300 * 1024) },
    })
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ code: "too_large" })
  })
})
