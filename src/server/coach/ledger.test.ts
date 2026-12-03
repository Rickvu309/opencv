import { readFileSync } from "node:fs"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { UserId } from "../../domain/ids.ts"
import { systemClock } from "../../domain/time.ts"
import { captureJob } from "../apply/capture/capture.ts"
import { type Database, openDatabase } from "../db/client.ts"
import { usageLedger } from "../db/schema/coach.ts"
import { importCv } from "../paper/import.ts"
import type { CoachTurn, ModelClient, StructuredCall, StructuredReply } from "./anthropic.ts"
import { meteredCall } from "./ledger.ts"

let database: Database
beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
})
afterAll(() => database.close())

const USAGE = { inputTokens: 1000, outputTokens: 200, cacheReadTokens: 0, cacheWriteTokens: 0 }
const POST =
  "Lumière is hiring a Junior Product Designer in Ho Chi Minh City. Apply by 2026-12-20. ".repeat(8)

/** A real-priced model that counts its calls. `reply` decides what each structured call answers. */
function countingModel(reply: (call: StructuredCall) => StructuredReply) {
  const calls: string[] = []
  const model: ModelClient = {
    runtime: "fake",
    async structured(call) {
      calls.push(call.purpose)
      return reply(call)
    },
    async coachTurn() {
      calls.push("coach")
      return { ok: false, model: "claude-sonnet-5-5", reason: "unavailable", usage: null }
    },
  }
  return { model, calls }
}

const fields = (): StructuredReply => ({
  ok: true,
  model: "claude-haiku-5-5",
  output: {
    role: { value: "Junior Product Designer", evidence: "Junior Product Designer" },
    company: { value: "Lumière", evidence: "Lumière" },
    deadline: { value: "2026-12-20", evidence: "2026-12-20" },
  },
  usage: USAGE,
})

const unparseable = (): StructuredReply => ({
  ok: false,
  model: "claude-sonnet-5-5",
  reason: "unparseable",
  usage: USAGE,
})

const oldCv = () => ({
  importId: crypto.randomUUID(),
  name: "old-cv.pdf",
  mediaType: "application/pdf" as const,
  bytes: new Uint8Array(
    readFileSync(new URL("../../../tests/fixtures/import/old-cv.pdf", import.meta.url)),
  ),
})

async function ledgerRows(userId: UserId) {
  return database.db.select().from(usageLedger).where(eq(usageLedger.userId, userId))
}

const newPerson = () => UserId.parse(crypto.randomUUID())

describe("every model call writes one ledger row and a replay calls nothing", () => {
  it("a repeated capture id returns the stored fields without calling the model again", async () => {
    const userId = newPerson()
    const { model, calls } = countingModel(fields)
    const input = { captureId: crypto.randomUUID(), text: POST }
    const first = await captureJob({ db: database.db, model }, userId, input)
    const again = await captureJob({ db: database.db, model }, userId, input)

    expect(calls).toEqual(["capture"])
    expect(again).toEqual(first)
    const rows = await ledgerRows(userId)
    expect(rows.map((r) => r.purpose)).toEqual(["capture"])
    expect(rows[0]?.costMicros).toBeGreaterThan(0)
  })

  it("a repeated import id whose call failed fails again without a second call", async () => {
    const userId = newPerson()
    const { model, calls } = countingModel(unparseable)
    const file = oldCv()
    expect((await importCv({ db: database.db, model }, userId, file)).kind).toBe("failed")
    expect((await importCv({ db: database.db, model }, userId, file)).kind).toBe("failed")

    expect(calls).toEqual(["import"])
    expect((await ledgerRows(userId)).map((r) => r.purpose)).toEqual(["import"])
  })

  it("a Coach turn replayed by its id returns the stored reply and its events", async () => {
    const userId = newPerson()
    const reply: CoachTurn = {
      ok: true,
      model: "claude-sonnet-5-5",
      content: [{ type: "text", text: "Here is your plan." }],
      toolUses: [],
      usage: USAGE,
    }
    const value = { reply, events: [{ t: "text", delta: "Here is your plan." }] }
    let invoked = 0
    const meta = {
      id: crypto.randomUUID(),
      userId,
      purpose: "coach" as const,
      now: systemClock().now,
    }
    const invoke = async () => {
      invoked++
      return { model: reply.model, usage: reply.usage, value }
    }
    const first = await meteredCall(database.db, meta, invoke, (s) => s as typeof value)
    const second = await meteredCall(database.db, meta, invoke, (s) => s as typeof value)

    expect(first.kind).toBe("called")
    expect(second).toEqual({ kind: "replayed", value })
    expect(invoked).toBe(1)
    expect(await ledgerRows(userId)).toHaveLength(1)
  })
})

describe("the Weekly limit is checked on the server before any model call", () => {
  it("refuses capture, import and a Coach turn without calling the model", async () => {
    const userId = newPerson()
    await database.db.insert(usageLedger).values({
      id: crypto.randomUUID(),
      userId,
      purpose: "coach",
      model: "claude-sonnet-5-5",
      inputTokens: 0,
      outputTokens: 0,
      costMicros: 10_000_000,
    })
    const { model, calls } = countingModel(fields)
    const db = database.db

    const captured = await captureJob({ db, model }, userId, {
      captureId: crypto.randomUUID(),
      text: POST,
    })
    const imported = await importCv({ db, model }, userId, oldCv())
    const turn = await meteredCall(
      db,
      { id: crypto.randomUUID(), userId, purpose: "coach", now: systemClock().now },
      async () => {
        calls.push("coach")
        return { model: "claude-sonnet-5-5", usage: USAGE, value: null }
      },
      () => null,
    )

    expect(captured.status).toBe("limit_reached")
    expect(imported.kind).toBe("limit_reached")
    expect(turn.kind).toBe("limit_reached")
    expect(calls).toEqual([])
    expect(await ledgerRows(userId)).toHaveLength(1)
  })
})
