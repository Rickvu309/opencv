import { and, isNotNull, lt, sql } from "drizzle-orm"
import { PgBoss } from "pg-boss"
import type { Db } from "../db/client.ts"
import { jobs } from "../db/schema/apply.ts"
import { paperSnapshots, papers } from "../db/schema/paper.ts"

const QUEUE = "purge-deleted"
const KEEP_DAYS = 30
const LOCAL_SCAN_MS = 6 * 60 * 60_000

/**
 * Hard-deletes jobs and Papers soft-deleted more than 30 days ago. A Paper whose snapshot is
 * the sent CV of a job that is still kept stays, since deleting it would take the snapshot.
 * Safe to repeat: a second run finds nothing older than the cutoff.
 */
export async function purgeDeleted(
  db: Db,
  now: Date = new Date(),
): Promise<{ jobs: number; papers: number }> {
  const cutoff = new Date(now.getTime() - KEEP_DAYS * 24 * 60 * 60_000)
  return db.transaction(async (tx) => {
    const goneJobs = await tx
      .delete(jobs)
      .where(and(isNotNull(jobs.deletedAt), lt(jobs.deletedAt, cutoff)))
      .returning({ id: jobs.id })
    const gonePapers = await tx
      .delete(papers)
      .where(
        and(
          isNotNull(papers.deletedAt),
          lt(papers.deletedAt, cutoff),
          sql`not exists (
            select 1 from ${jobs} join ${paperSnapshots} on ${paperSnapshots.id} = ${jobs.sentSnapshotId}
            where ${paperSnapshots.paperId} = ${papers.id}
          )`,
        ),
      )
      .returning({ id: papers.id })
    return { jobs: goneJobs.length, papers: gonePapers.length }
  })
}

/** Runs the purge daily at 03:00 UTC through pg-boss, or every six hours without Postgres. */
export async function startPurge(url: string | undefined, db: Db): Promise<() => Promise<void>> {
  const run = async () => {
    const gone = await purgeDeleted(db)
    if (gone.jobs + gone.papers > 0) {
      console.log(`purge: removed ${gone.jobs} jobs and ${gone.papers} Papers`)
    }
  }
  if (!url) {
    const timer = setInterval(() => void run().catch(console.error), LOCAL_SCAN_MS)
    return async () => clearInterval(timer)
  }
  const boss = new PgBoss(url)
  boss.on("error", (error) => console.error("pg-boss", error))
  await boss.start()
  await boss.createQueue(QUEUE)
  await boss.schedule(QUEUE, "0 3 * * *")
  await boss.work(QUEUE, run)
  return () => boss.stop({ graceful: true })
}
