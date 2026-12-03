import { eq, sql } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { DEFAULT_STAGE } from "../../domain/apply/stages.ts"
import { type CommandId, UserId } from "../../domain/ids.ts"
import { systemClock } from "../../domain/time.ts"
import { insertJobs } from "../apply/jobs.ts"
import { type Database, openDatabase } from "../db/client.ts"
import { jobs } from "../db/schema/apply.ts"
import { paperSnapshots, papers } from "../db/schema/paper.ts"
import { withUserTx } from "../db/user-tx.ts"
import { dispatch } from "../registry/dispatch.ts"
import { purgeDeleted } from "./purge.ts"

let database: Database
const linh = UserId.parse("9d0e1f2a-3b4c-4d5e-9f6a-7b8c9d0e1f2a")
const DAY = 24 * 60 * 60_000

beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
})
afterAll(() => database.close())

async function newPaper(title: string): Promise<string> {
  const res = await dispatch(
    database.db,
    "paper.create",
    { commandId: crypto.randomUUID(), input: { kind: "cv", title } },
    { kind: "person", userId: linh },
    systemClock(),
  )
  if (!res.ok) throw new Error(res.error.code)
  return (res.value.response.result as { paperId: string }).paperId
}

async function newJob(number: number): Promise<string> {
  const now = systemClock().now
  const [id] = await withUserTx(database.db, linh, crypto.randomUUID() as CommandId, (tx) =>
    insertJobs(tx, [
      {
        number,
        stage: DEFAULT_STAGE,
        role: `Role ${number}`,
        company: "Lumière",
        createdAt: now,
        stageEnteredAt: now,
        lastActivityAt: now,
      },
    ]),
  )
  if (!id) throw new Error("job not seeded")
  return id
}

const deletedDaysAgo = (days: number) => new Date(Date.now() - days * DAY)

describe("purgeDeleted", () => {
  it("removes jobs and Papers deleted over 30 days ago and keeps a sent CV a job points to", async () => {
    const oldJob = await newJob(1)
    const recentJob = await newJob(2)
    const keeper = await newJob(3)
    const oldPaper = await newPaper("Old CV")
    const sentPaper = await newPaper("Sent CV")
    const db = database.db
    await db
      .update(jobs)
      .set({ deletedAt: deletedDaysAgo(31) })
      .where(eq(jobs.id, oldJob))
    await db
      .update(jobs)
      .set({ deletedAt: deletedDaysAgo(5) })
      .where(eq(jobs.id, recentJob))
    await db
      .update(papers)
      .set({ deletedAt: deletedDaysAgo(40) })
      .where(sql`${papers.id} in (${oldPaper}, ${sentPaper})`)
    const [snapshot] = await db
      .insert(paperSnapshots)
      .values({ paperId: sentPaper, userId: linh, kind: "sent", version: 1, doc: { type: "doc" } })
      .returning({ id: paperSnapshots.id })
    await db.update(jobs).set({ sentSnapshotId: snapshot?.id }).where(eq(jobs.id, keeper))

    expect(await purgeDeleted(db)).toEqual({ jobs: 1, papers: 1 })
    const jobIds = (await db.select({ id: jobs.id }).from(jobs)).map((j) => j.id)
    expect(jobIds.sort()).toEqual([recentJob, keeper].sort())
    const paperIds = (await db.select({ id: papers.id }).from(papers)).map((p) => p.id)
    expect(paperIds).toContain(sentPaper)
    expect(paperIds).not.toContain(oldPaper)
    expect(await purgeDeleted(db)).toEqual({ jobs: 0, papers: 0 })
  })
})
