import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import type { Actor } from "../../domain/change/index.ts"
import { type CommandId, UserId } from "../../domain/ids.ts"
import { DEFAULT_ZONE, type Instant, clockAt, systemClock } from "../../domain/time.ts"
import { type Database, openDatabase } from "../db/client.ts"
import { jobs } from "../db/schema/apply.ts"
import { paperSnapshots } from "../db/schema/paper.ts"
import { withUserTx } from "../db/user-tx.ts"
import { dispatch } from "../registry/dispatch.ts"
import { insertJobs } from "./jobs.ts"
import { readBoard } from "./read.ts"

let database: Database
const userId = UserId.parse("3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f")
const person: Actor = { kind: "person", userId }
const at = "2026-11-29T02:30:00.000Z" as Instant
const { today } = clockAt(at, DEFAULT_ZONE)
let number = 0

beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
})
afterAll(() => database.close())

async function send(name: string, input: unknown) {
  const body = { commandId: crypto.randomUUID() as CommandId, input }
  const res = await dispatch(database.db, name, body, person, systemClock())
  if (!res.ok) return res
  return { ok: true as const, ...res.value.response }
}

async function newJob(stage: "maybe" | "closed" = "maybe") {
  number += 1
  const [id] = await withUserTx(database.db, userId, crypto.randomUUID() as CommandId, (tx) =>
    insertJobs(tx, [
      {
        number,
        stage,
        role: "Marketing intern",
        company: "Lumière",
        closedOn: stage === "closed" ? today : null,
        createdAt: at,
        stageEnteredAt: at,
        lastActivityAt: at,
      },
    ]),
  )
  return id as string
}

const stageOf = async (jobId: string) =>
  (await readBoard(database.db, userId)).cards.find((c) => c.id === jobId)?.stage

describe("job.move through the dispatcher", () => {
  it("freezes the sent CV when a job is marked as applied, once", async () => {
    const created = await send("paper.create", { kind: "cv", title: "Junior Marketing CV" })
    if (!created.ok) throw new Error(created.error.code)
    const { paperId } = created.result as { paperId: string }
    const jobId = await newJob()

    const marked = await send("job.move", {
      jobId,
      entry: { to: "applied", application: { appliedOn: today, sentPaperId: paperId } },
    })
    expect(marked.ok).toBe(true)
    const [job] = await database.db.select().from(jobs).where(eq(jobs.id, jobId))
    expect(job).toMatchObject({ stage: "applied", appliedOn: today, sentPaperId: paperId })
    const snapshots = await database.db
      .select()
      .from(paperSnapshots)
      .where(eq(paperSnapshots.paperId, paperId))
    expect(snapshots).toEqual([
      expect.objectContaining({ id: job?.sentSnapshotId, kind: "sent", userId }),
    ])

    // Undo, then undo the undo: the job points at the same copy and no second copy is taken.
    if (!marked.ok) return
    const undone = await send("receipt.undo", { receiptId: marked.receiptId })
    if (!undone.ok) throw new Error(undone.error.code)
    expect(await stageOf(jobId)).toBe("maybe")
    const redone = await send("receipt.undo", { receiptId: undone.receiptId })
    expect(redone.ok).toBe(true)
    expect(await stageOf(jobId)).toBe("applied")
    const again = await database.db
      .select({ id: paperSnapshots.id })
      .from(paperSnapshots)
      .where(eq(paperSnapshots.paperId, paperId))
    expect(again).toHaveLength(1)
  })

  it("undoes a close, and refuses once a second move followed", async () => {
    const jobId = await newJob()
    const closed = await send("job.move", { jobId, entry: { to: "closed", reason: null } })
    if (!closed.ok) throw new Error(closed.error.code)
    expect(await send("receipt.undo", { receiptId: closed.receiptId })).toMatchObject({ ok: true })
    expect(await stageOf(jobId)).toBe("maybe")

    const first = await send("job.move", { jobId, entry: { to: "interview" } })
    if (!first.ok) throw new Error(first.error.code)
    await send("job.move", { jobId, entry: { to: "offer" } })
    const refused = await send("receipt.undo", { receiptId: first.receiptId })
    expect(refused).toMatchObject({ ok: false, error: { code: "changed_since" } })
    expect(await stageOf(jobId)).toBe("offer")
  })

  it("sets a close reason on a closed job", async () => {
    const jobId = await newJob("closed")
    await send("job.move", { jobId, entry: { to: "closed", reason: "not_selected" } })
    const card = (await readBoard(database.db, userId)).cards.find((c) => c.id === jobId)
    expect(card).toMatchObject({ stage: "closed", closedOn: today, closeReason: "not_selected" })
  })
})

describe("job.delete", () => {
  it("takes the job off the board and refuses a second delete", async () => {
    const jobId = await newJob()
    const before = (await readBoard(database.db, userId)).version
    expect(await send("job.delete", { jobId })).toMatchObject({ ok: true })
    const board = await readBoard(database.db, userId)
    expect(board.cards.some((c) => c.id === jobId)).toBe(false)
    expect(board.version).toBe(before + 1)
    expect(await send("job.delete", { jobId })).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    })
  })
})
