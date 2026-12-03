import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type CommandId, UserId } from "../../domain/ids.ts"
import { DEFAULT_ZONE, type Instant, addDays, clockAt, instantAt } from "../../domain/time.ts"
import { type Database, openDatabase } from "../db/client.ts"
import { userClock } from "../db/schema/core.ts"
import { withUserTx } from "../db/user-tx.ts"
import { type SeedJob, insertJobs } from "./jobs.ts"
import type { PulseHub } from "../pulse.ts"
import { boardRoutes, markMovesSeen, readBoard } from "./read.ts"
import { sweepQuiet } from "./sweep.ts"

let database: Database
const linh = UserId.parse("7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d")
const now = "2026-11-29T02:30:00.000Z" as Instant
const { today } = clockAt(now, DEFAULT_ZONE)
const daysAgo = (n: number) => instantAt(addDays(today, -n), "09:00", DEFAULT_ZONE)

const job = (number: number, stage: SeedJob["stage"], quiet: number): SeedJob => ({
  number,
  stage,
  role: `Role ${number}`,
  company: "Lumière",
  appliedOn: stage === "applied" ? addDays(today, -quiet) : null,
  followUpOn: stage === "applied" ? addDays(today, 7 - quiet) : null,
  rounds: [],
  createdAt: daysAgo(quiet),
  stageEnteredAt: daysAgo(quiet),
  lastActivityAt: daysAgo(quiet),
})

beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
  await withUserTx(database.db, linh, crypto.randomUUID() as CommandId, (tx) =>
    insertJobs(tx, [
      job(1, "maybe", 30),
      job(2, "applied", 31),
      job(3, "interview", 45),
      job(4, "maybe", 29),
    ]),
  )
})
afterAll(() => database.close())

const stages = async () =>
  Object.fromEntries((await readBoard(database.db, linh)).cards.map((c) => [c.number, c.stage]))

describe("sweepQuiet", () => {
  it("moves Maybe? and Applied after 30 quiet days, never Interview", async () => {
    const before = await readBoard(database.db, linh)
    expect(await sweepQuiet(database.db, linh, now)).toBe(2)
    expect(await stages()).toEqual({ 1: "not_now", 2: "not_now", 3: "interview", 4: "maybe" })

    const after = await readBoard(database.db, linh)
    expect(after.version).toBe(before.version + 2)
    expect(after.quietMoves).toHaveLength(2)
    const moved = after.cards.find((c) => c.number === 1)
    expect(moved).toMatchObject({ notNowSince: today, lastActivityAt: daysAgo(30) })
  })

  it("changes nothing on a second sweep, the same day or the next", async () => {
    const version = (await readBoard(database.db, linh)).version
    expect(await sweepQuiet(database.db, linh, now)).toBe(0)
    await database.db.update(userClock).set({ lastSweptOn: null }).where(eq(userClock.userId, linh))
    expect(await sweepQuiet(database.db, linh, now)).toBe(0)
    expect((await readBoard(database.db, linh)).version).toBe(version)
  })

  it("moves the job that turns 30 quiet days on the next local day", async () => {
    const tomorrow = instantAt(addDays(today, 1), "00:01", DEFAULT_ZONE)
    expect(await sweepQuiet(database.db, linh, tomorrow)).toBe(1)
    expect((await stages())[4]).toBe("not_now")
  })

  it("stops listing moves the person has seen, and the read never writes", async () => {
    const board = await readBoard(database.db, linh)
    await markMovesSeen(
      database.db,
      linh,
      board.quietMoves.map((m) => m.receiptId),
    )
    const again = await readBoard(database.db, linh)
    expect(again.quietMoves).toEqual([])
    expect(again.version).toBe(board.version)
  })
})

describe("POST /api/board/seen", () => {
  const post = (body: unknown) =>
    boardRoutes({ db: database.db, pulses: {} as PulseHub, identify: () => linh }).request(
      "/board/seen",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: typeof body === "string" ? body : JSON.stringify(body),
      },
    )

  it("refuses anything but a list of receipt ids with 400", async () => {
    for (const body of [
      "not json",
      {},
      { receiptIds: "3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f" },
      { receiptIds: [42] },
      { receiptIds: ["------------------------------------"] },
      { receiptIds: ["3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6fx"] },
      { receiptIds: [], extra: true },
    ]) {
      expect((await post(body)).status, JSON.stringify(body)).toBe(400)
    }
  })

  it("marks receipt ids seen with 204", async () => {
    expect((await post({ receiptIds: [crypto.randomUUID()] })).status).toBe(204)
  })
})
