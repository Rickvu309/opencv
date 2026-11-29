import { sql } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import type { Actor } from "../../domain/change/index.ts"
import { type CommandId, UserId } from "../../domain/ids.ts"
import { systemClock } from "../../domain/time.ts"
import { type Database, openDatabase, queryRows } from "../db/client.ts"
import { type Pulse, startPulseHub } from "../pulse.ts"
import { dispatch } from "./dispatch.ts"

let database: Database
const linh = UserId.parse("1f2e3d4c-5b6a-4987-8a6b-5c4d3e2f1a0b")
const other = UserId.parse("2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d")
const person = (userId: UserId): Actor => ({ kind: "person", userId })

beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
})
afterAll(() => database.close())

const newId = () => crypto.randomUUID() as CommandId
const run = (body: unknown, userId = linh, name = "note.set") =>
  dispatch(database.db, name, body, person(userId), systemClock())

async function count(table: "receipts" | "demo_notes") {
  const [row] = await queryRows<{ n: number }>(
    database.db,
    sql`select count(*)::int as n from ${sql.identifier(table)}`,
  )
  return row?.n ?? 0
}

describe("dispatch", () => {
  it("replays a command id with the stored response and one receipt", async () => {
    const body = { commandId: newId(), input: { title: "Replay" } }
    const before = await count("receipts")
    const first = await run(body)
    const second = await run(body)
    expect(first.ok && second.ok).toBe(true)
    if (!first.ok || !second.ok) return
    expect(second.value.response).toEqual(first.value.response)
    expect([first.value.replayed, second.value.replayed]).toEqual([false, true])
    expect(await count("receipts")).toBe(before + 1)
  })

  it("refuses a reused command id with different input and changes nothing", async () => {
    const commandId = newId()
    await run({ commandId, input: { title: "One" } })
    const notes = await count("demo_notes")
    expect(await run({ commandId, input: { title: "Two" } })).toEqual({
      ok: false,
      error: { code: "idempotency_mismatch" },
    })
    expect(await count("demo_notes")).toBe(notes)
  })

  it("answers not_found for another person's row", async () => {
    const mine = await run({ commandId: newId(), input: { title: "Mine" } })
    if (!mine.ok) throw new Error("create failed")
    const noteId = (mine.value.response.result as { noteId: string }).noteId
    const forged = await run({ commandId: newId(), input: { noteId, title: "Theirs" } }, other)
    expect(forged).toEqual({ ok: false, error: { code: "not_found" } })
  })

  it("refuses bad input with a field path", async () => {
    expect(await run({ commandId: newId(), input: { title: 42 } })).toMatchObject({
      ok: false,
      error: { code: "schema", path: "input.title" },
    })
    expect(await run({ commandId: "nope", input: {} })).toMatchObject({
      error: { code: "schema", path: "commandId" },
    })
    expect(await run({ commandId: newId(), input: {} }, linh, "note.nope")).toEqual({
      ok: false,
      error: { code: "not_found" },
    })
  })

  it("refuses a stale expected version", async () => {
    const created = await run({ commandId: newId(), input: { title: "Versioned" } })
    if (!created.ok) throw new Error("create failed")
    const noteId = (created.value.response.result as { noteId: string }).noteId
    expect(
      await run({
        commandId: newId(),
        input: { noteId, text: "x" },
        expect: [{ id: noteId, version: 7 }],
      }),
    ).toEqual({
      ok: false,
      error: { code: "out_of_date", id: noteId, expected: 7, actual: 1 },
    })
  })

  it("bumps the clock and sends a pulse on commit", async () => {
    const hub = await startPulseHub(database)
    const heard: Pulse[] = []
    const stop = hub.subscribe(linh, (p) => heard.push(p))
    const res = await run({ commandId: newId(), input: { title: "Pulse" } })
    if (!res.ok) throw new Error("command failed")
    await expect
      .poll(() => heard.at(-1))
      .toEqual({ kind: "clock", version: res.value.response.board.version })
    expect(res.value.response.board.version).toBe(res.value.response.board.prev + 1)
    stop()
    await hub.close()
  })

  it("forbids the Coach a command with no tool", async () => {
    const coach: Actor = {
      kind: "coach",
      userId: linh,
      runId: newId() as never,
      toolUseId: "toolu_1" as never,
    }
    const res = await dispatch(
      database.db,
      "note.set",
      { commandId: newId(), input: {} },
      coach,
      systemClock(),
    )
    expect(res).toEqual({ ok: false, error: { code: "forbidden", reason: "coach_never" } })
  })
})
