import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type CommandId, UserId } from "../../domain/ids.ts"
import { sql } from "drizzle-orm"
import { DEFAULT_ZONE, type Instant, clockAt, systemClock } from "../../domain/time.ts"
import { type Database, openDatabase, queryRows } from "../db/client.ts"
import { userRead, withUserTx } from "../db/user-tx.ts"
import { insertJobs } from "../apply/jobs.ts"
import { DEFAULT_STAGE } from "../../domain/apply/stages.ts"
import { dispatch } from "../registry/dispatch.ts"
import { FAVORITES_SHOWN, listFavorites } from "./favorites.ts"

let database: Database
const linh = UserId.parse("3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f")
const other = UserId.parse("4d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a")
let cv: string
let job: string

beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
  const created = await dispatch(
    database.db,
    "paper.create",
    {
      commandId: crypto.randomUUID() as CommandId,
      input: { kind: "cv", title: "Junior Marketing CV" },
    },
    { kind: "person", userId: linh },
    systemClock(),
  )
  if (!created.ok) throw new Error(created.error.code)
  cv = (created.value.response.result as { paperId: string }).paperId
  const now = systemClock().now
  const [jobId] = await withUserTx(database.db, linh, crypto.randomUUID() as CommandId, (tx) =>
    insertJobs(tx, [
      {
        number: 12,
        stage: DEFAULT_STAGE,
        role: "Marketing intern",
        company: "Lumière",
        createdAt: now,
        stageEnteredAt: now,
        lastActivityAt: now,
      },
    ]),
  )
  if (!jobId) throw new Error("job not seeded")
  job = jobId
})
afterAll(() => database.close())

const toggle = (input: object, userId = linh, clock = systemClock()) =>
  dispatch(
    database.db,
    "favorite.toggle",
    { commandId: crypto.randomUUID() as CommandId, input },
    { kind: "person", userId },
    clock,
  )
const list = (userId = linh) => listFavorites(userRead(database.db, userId))

describe("favorite.toggle", () => {
  it("adds papers and jobs, oldest first, for this person only", async () => {
    await toggle({ kind: "paper", targetId: cv, on: true })
    await toggle({ kind: "job", targetId: job, on: true })
    expect(await list()).toEqual([
      { targetId: cv, kind: "paper", title: "Junior Marketing CV", number: null },
      { targetId: job, kind: "job", title: "Marketing intern", number: 12 },
    ])
    expect(await list(other)).toEqual([])
  })

  it("changes nothing when the favorite is already in the asked state", async () => {
    const again = await toggle({ kind: "paper", targetId: cv, on: true })
    expect(again.ok && again.value.response.board.version).toBe(
      again.ok && again.value.response.board.prev,
    )
  })

  it("turns off, back on and undoes through the receipt", async () => {
    await toggle({ kind: "job", targetId: job, on: false })
    expect((await list()).map((f) => f.targetId)).toEqual([cv])

    const back = await toggle({ kind: "job", targetId: job, on: true })
    expect((await list()).map((f) => f.targetId)).toEqual([cv, job])
    if (!back.ok) throw new Error("toggle refused")

    const undone = await dispatch(
      database.db,
      "receipt.undo",
      {
        commandId: crypto.randomUUID() as CommandId,
        input: { receiptId: back.value.response.receiptId },
      },
      { kind: "person", userId: linh },
      systemClock(),
    )
    expect(undone.ok).toBe(true)
    expect((await list()).map((f) => f.targetId)).toEqual([cv])
  })

  it("refuses a kind outside papers and jobs", async () => {
    const refused = await toggle({
      kind: "proof",
      targetId: job,
      on: true,
    })
    expect(refused.ok).toBe(false)
  })

  it("refuses a paper that is missing, another person's or deleted, and stores nothing", async () => {
    const theirs = await dispatch(
      database.db,
      "paper.create",
      { commandId: crypto.randomUUID() as CommandId, input: { kind: "cv" } },
      { kind: "person", userId: other },
      systemClock(),
    )
    if (!theirs.ok) throw new Error(theirs.error.code)
    const theirCv = (theirs.value.response.result as { paperId: string }).paperId
    const mine = await dispatch(
      database.db,
      "paper.create",
      { commandId: crypto.randomUUID() as CommandId, input: { kind: "cv" } },
      { kind: "person", userId: linh },
      systemClock(),
    )
    if (!mine.ok) throw new Error(mine.error.code)
    const deleted = (mine.value.response.result as { paperId: string }).paperId
    await dispatch(
      database.db,
      "paper.delete",
      { commandId: crypto.randomUUID() as CommandId, input: { paperId: deleted } },
      { kind: "person", userId: linh },
      systemClock(),
    )

    for (const targetId of [crypto.randomUUID(), theirCv, deleted]) {
      const refused = await toggle({ kind: "paper", targetId, on: true })
      expect(refused).toEqual({ ok: false, error: { code: "not_found" } })
      const [row] = await queryRows<{ n: number }>(
        database.db,
        sql`select count(*)::int as n from favorites where target_id = ${targetId}`,
      )
      expect(row?.n).toBe(0)
    }
  })

  it("refuses a job that is missing, another person's or deleted, and stores nothing", async () => {
    const seed = (number: number) => {
      const now = systemClock().now
      return {
        number,
        stage: DEFAULT_STAGE,
        role: "Brand intern",
        company: "Nami Labs",
        createdAt: now,
        stageEnteredAt: now,
        lastActivityAt: now,
      }
    }
    const [theirJob] = await withUserTx(
      database.db,
      other,
      crypto.randomUUID() as CommandId,
      (tx) => insertJobs(tx, [seed(1)]),
    )
    const [deleted] = await withUserTx(database.db, linh, crypto.randomUUID() as CommandId, (tx) =>
      insertJobs(tx, [seed(40)]),
    )
    if (!theirJob || !deleted) throw new Error("jobs not seeded")
    await queryRows(database.db, sql`update jobs set deleted_at = now() where id = ${deleted}`)

    for (const targetId of [crypto.randomUUID(), theirJob, deleted]) {
      const refused = await toggle({ kind: "job", targetId, on: true })
      expect(refused).toEqual({ ok: false, error: { code: "not_found" } })
      const [row] = await queryRows<{ n: number }>(
        database.db,
        sql`select count(*)::int as n from favorites where target_id = ${targetId}`,
      )
      expect(row?.n).toBe(0)
    }
  })

  it("lists the newest favorites the sidebar can show, oldest first", async () => {
    const many = UserId.parse("5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b")
    const now = systemClock().now
    const ids = await withUserTx(database.db, many, crypto.randomUUID() as CommandId, (tx) =>
      insertJobs(
        tx,
        Array.from({ length: FAVORITES_SHOWN + 5 }, (_, i) => ({
          number: i + 1,
          stage: DEFAULT_STAGE,
          role: `Job ${i}`,
          company: "Lumière",
          createdAt: now,
          stageEnteredAt: now,
          lastActivityAt: now,
        })),
      ),
    )
    for (const [i, targetId] of ids.entries()) {
      const at = new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString() as Instant
      await toggle({ kind: "job", targetId, on: true }, many, clockAt(at, DEFAULT_ZONE))
    }
    expect(FAVORITES_SHOWN).toBe(20)
    expect((await list(many)).map((f) => f.targetId)).toEqual(ids.slice(5))
  })
})
