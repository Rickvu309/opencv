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
const run = (body: unknown, userId = linh, name = "paper.create") =>
  dispatch(database.db, name, body, person(userId), systemClock())

async function count(table: "receipts" | "papers") {
  const [row] = await queryRows<{ n: number }>(
    database.db,
    sql`select count(*)::int as n from ${sql.identifier(table)}`,
  )
  return row?.n ?? 0
}

describe("dispatch", () => {
  it("replays a command id with the stored response and one receipt", async () => {
    const body = { commandId: newId(), input: { kind: "cv", title: "Replay" } }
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
    await run({ commandId, input: { kind: "cv", title: "One" } })
    const papers = await count("papers")
    expect(await run({ commandId, input: { kind: "cv", title: "Two" } })).toEqual({
      ok: false,
      error: { code: "idempotency_mismatch" },
    })
    expect(await count("papers")).toBe(papers)
  })

  it("answers not_found for another person's row", async () => {
    const mine = await run({ commandId: newId(), input: { kind: "cv", title: "Mine" } })
    if (!mine.ok) throw new Error("create failed")
    const paperId = (mine.value.response.result as { paperId: string }).paperId
    const forged = await run(
      { commandId: newId(), input: { paperId, title: "Theirs" } },
      other,
      "paper.rename",
    )
    expect(forged).toEqual({ ok: false, error: { code: "not_found" } })
  })

  it("refuses bad input with a field path", async () => {
    expect(await run({ commandId: newId(), input: { kind: "cv", title: 42 } })).toMatchObject({
      ok: false,
      error: { code: "schema", path: "input.title" },
    })
    expect(await run({ commandId: "nope", input: {} })).toMatchObject({
      error: { code: "schema", path: "commandId" },
    })
    expect(await run({ commandId: newId(), input: {} }, linh, "paper.nope")).toEqual({
      ok: false,
      error: { code: "not_found" },
    })
  })

  it("refuses a stale expected version", async () => {
    const created = await run({ commandId: newId(), input: { kind: "cv", title: "Versioned" } })
    if (!created.ok) throw new Error("create failed")
    const paperId = (created.value.response.result as { paperId: string }).paperId
    expect(
      await run(
        {
          commandId: newId(),
          input: { paperId, title: "x" },
          expect: [{ id: paperId, version: 7 }],
        },
        linh,
        "paper.rename",
      ),
    ).toEqual({
      ok: false,
      error: { code: "out_of_date", id: paperId, expected: 7, actual: 1 },
    })
  })

  it("bumps the clock and sends a pulse on commit", async () => {
    const hub = await startPulseHub(database)
    const heard: Pulse[] = []
    const stop = hub.subscribe(linh, (p) => heard.push(p))
    const res = await run({ commandId: newId(), input: { kind: "cv", title: "Pulse" } })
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
      "paper.create",
      { commandId: newId(), input: { kind: "cv" } },
      coach,
      systemClock(),
    )
    expect(res).toEqual({ ok: false, error: { code: "forbidden", reason: "coach_never" } })
  })

  it("gives two people who send the same command id their own new rows", async () => {
    const commandId = newId()
    const mine = await run({ commandId, input: { kind: "cv", title: "Linh's" } }, linh)
    const theirs = await run({ commandId, input: { kind: "cv", title: "Theirs" } }, other)
    expect([mine, theirs]).toMatchObject([{ ok: true }, { ok: true }])
    if (!mine.ok || !theirs.ok) return
    expect(theirs.value.response.result).not.toEqual(mine.value.response.result)
    const titles = await queryRows<{ title: string }>(
      database.db,
      sql`select title from papers where user_id in (${linh}, ${other}) and title in ('Linh''s', 'Theirs')`,
    )
    expect(titles.map((r) => r.title).sort()).toEqual(["Linh's", "Theirs"])

    const jobId = newId()
    for (const userId of [linh, other]) {
      const added = await run(
        {
          commandId: jobId,
          input: { jobs: [{ role: "Designer", company: "Lumière", deadline: null, url: null }] },
        },
        userId,
        "job.add",
      )
      expect(added).toMatchObject({ ok: true })
    }
    const [jobs] = await queryRows<{ n: number }>(
      database.db,
      sql`select count(distinct id)::int as n from jobs where user_id in (${linh}, ${other}) and company = 'Lumière'`,
    )
    expect(jobs?.n).toBe(2)
  })
})
