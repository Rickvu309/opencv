import { and, desc, eq, lte, sql } from "drizzle-orm"
import type { PaperDocJson } from "../../domain/paper/json.ts"
import type { Db } from "../db/client.ts"
import { paperSnapshots, paperSteps } from "../db/schema/paper.ts"

const SNAPSHOT_EVERY_STEPS = 50
const SNAPSHOT_EVERY_MS = 5 * 60_000
/** A tab offline this long can still rebase, because the steps under a snapshot stay this long. */
export const KEEP_STEPS_MS = 30 * 24 * 60 * 60_000

export type SnapshotSource = {
  readonly id: string
  readonly userId: string
  readonly createdAt: Date
  readonly doc: PaperDocJson
  readonly docVersion: number
}

/**
 * Takes a periodic snapshot every 50 steps or 5 minutes of edits, then drops the steps
 * under any snapshot older than 30 days. Runs inside the append transaction.
 */
export async function snapshotIfDue(db: Db, paper: SnapshotSource, now: Date): Promise<boolean> {
  const [latest] = await db
    .select({ version: paperSnapshots.version, createdAt: paperSnapshots.createdAt })
    .from(paperSnapshots)
    .where(and(eq(paperSnapshots.paperId, paper.id), eq(paperSnapshots.kind, "periodic")))
    .orderBy(desc(paperSnapshots.version))
    .limit(1)
  const base = latest?.version ?? 0
  const since = latest?.createdAt ?? paper.createdAt
  const due =
    paper.docVersion - base >= SNAPSHOT_EVERY_STEPS ||
    (paper.docVersion > base && now.getTime() - since.getTime() >= SNAPSHOT_EVERY_MS)
  if (!due) return false

  await db.insert(paperSnapshots).values({
    paperId: paper.id,
    userId: paper.userId,
    kind: "periodic",
    version: paper.docVersion,
    doc: paper.doc,
    createdAt: now,
  })
  const cutoff = new Date(now.getTime() - KEEP_STEPS_MS)
  await db.delete(paperSteps).where(
    and(
      eq(paperSteps.paperId, paper.id),
      lte(
        paperSteps.version,
        sql`(select coalesce(max(${paperSnapshots.version}), 0) from ${paperSnapshots}
               where ${paperSnapshots.paperId} = ${paper.id} and ${paperSnapshots.kind} = 'periodic'
               and ${paperSnapshots.createdAt} < ${cutoff.toISOString()}::timestamptz)`,
      ),
    ),
  )
  return true
}

/** Keeps the text of a tab that fell behind the retained steps, so Version history can show it. */
export async function saveRecoverySnapshot(
  db: Db,
  paper: Pick<SnapshotSource, "id" | "userId" | "docVersion">,
  doc: PaperDocJson,
  now: Date,
): Promise<void> {
  await db.insert(paperSnapshots).values({
    paperId: paper.id,
    userId: paper.userId,
    kind: "recovery",
    version: paper.docVersion,
    doc,
    createdAt: now,
  })
}
