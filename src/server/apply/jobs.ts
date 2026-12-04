import { type SQLWrapper, and, eq, inArray, isNull, notInArray, sql } from "drizzle-orm"
import { Hono } from "hono"
import { z } from "zod"
import { jobMove } from "../../domain/apply/commands/job-move.ts"
import { type Job, jobAggregate } from "../../domain/apply/job.ts"
import {
  CloseReason,
  NOT_NOW_WHY,
  STAGE,
  STEP_TEMPLATES,
  StageId,
  type StepTemplate,
} from "../../domain/apply/stages.ts"
import type { CommandId } from "../../domain/ids.ts"
import { Instant, LocalDate, dateFromInstant, instantFromDate } from "../../domain/time.ts"
import { jobInterviews, jobSteps, jobs } from "../db/schema/apply.ts"
import { userClock } from "../db/schema/core.ts"
import { paperSnapshots, papers } from "../db/schema/paper.ts"
import { type Tx, withUserTx } from "../db/user-tx.ts"
import type { ApiDeps } from "../registry/http.ts"
import type { Repository } from "../registry/repositories.ts"
import type { Slice } from "../../domain/change/index.ts"
import { canonicalKeyOf } from "./capture/canonical.ts"

type JobRecord = typeof jobs.$inferSelect

const instant = (d: Date) => instantFromDate(d)
const maybeDate = (i: Instant | null) => (i ? dateFromInstant(i) : null)

function toJob(
  r: JobRecord,
  steps: (typeof jobSteps.$inferSelect)[],
  rounds: (typeof jobInterviews.$inferSelect)[],
): Job {
  return {
    id: r.id,
    version: r.version,
    deletedAt: r.deletedAt ? instant(r.deletedAt) : null,
    number: r.number,
    stage: r.stage,
    role: r.role,
    company: r.company,
    deadline: r.deadline as LocalDate | null,
    url: r.url,
    cvPaperId: r.cvPaperId,
    appliedOn: r.appliedOn as LocalDate | null,
    sentPaperId: r.sentPaperId,
    sentSnapshotId: r.sentSnapshotId,
    followUpOn: r.followUpOn as LocalDate | null,
    replyBy: r.replyBy as LocalDate | null,
    offerTerms: r.offerTerms,
    offerStartsOn: r.offerStartsOn as LocalDate | null,
    closedOn: r.closedOn as LocalDate | null,
    closeReason: r.closeReason,
    notNowSince: r.notNowSince as LocalDate | null,
    notNowWhy: r.notNowWhy,
    note: r.note,
    steps: steps
      .sort((a, b) => a.position - b.position)
      .map((s) => ({
        id: s.id,
        position: s.position,
        template: s.template as Job["steps"][number]["template"],
        label: s.label,
        done: s.done,
        seededFor: s.seededFor,
      })),
    interviews: rounds
      .sort((a, b) => a.round - b.round)
      .map((i) => ({
        id: i.id,
        round: i.round,
        startsAt: i.startsAt ? instant(i.startsAt) : null,
        endsAt: i.endsAt ? instant(i.endsAt) : null,
        place: i.place,
        with: i.withWhom,
      })),
    stageEnteredAt: instant(r.stageEnteredAt),
    lastActivityAt: instant(r.lastActivityAt),
    createdAt: instant(r.createdAt),
  }
}

/** The columns a write may change. `number` and `created_at` are set once, on insert. */
function jobValues(row: Job) {
  return {
    stage: row.stage,
    role: row.role,
    company: row.company,
    deadline: row.deadline,
    url: row.url,
    canonicalKey: canonicalKeyOf(row.url),
    cvPaperId: row.cvPaperId,
    appliedOn: row.appliedOn,
    sentPaperId: row.sentPaperId,
    sentSnapshotId: row.sentSnapshotId,
    followUpOn: row.followUpOn,
    replyBy: row.replyBy,
    offerTerms: row.offerTerms,
    offerStartsOn: row.offerStartsOn,
    closedOn: row.closedOn,
    closeReason: row.closeReason,
    notNowSince: row.notNowSince,
    notNowWhy: row.notNowWhy,
    note: row.note,
    stageEnteredAt: dateFromInstant(row.stageEnteredAt),
    lastActivityAt: dateFromInstant(row.lastActivityAt),
    deletedAt: maybeDate(row.deletedAt),
  }
}

export const jobRepository: Repository<Job> = {
  kind: jobAggregate,
  async load(tx, ids) {
    if (ids.length === 0) return new Map()
    const rows = await tx.db
      .select()
      .from(jobs)
      .where(and(eq(jobs.userId, tx.userId), inArray(jobs.id, [...ids])))
    if (rows.length === 0) return new Map()
    const found = rows.map((r) => r.id)
    const steps = await tx.db.select().from(jobSteps).where(inArray(jobSteps.jobId, found))
    const rounds = await tx.db
      .select()
      .from(jobInterviews)
      .where(inArray(jobInterviews.jobId, found))
    return new Map(
      rows.map((r) => [
        r.id,
        toJob(
          r,
          steps.filter((s) => s.jobId === r.id),
          rounds.filter((i) => i.jobId === r.id),
        ),
      ]),
    )
  },
  /** A move to Applied freezes its sent CV, so that CV must be a live Paper of this person's. */
  async refuse(tx, command, input) {
    if (command !== jobMove.name) return null
    const { entry } = jobMove.input.parse(input)
    if (entry.to !== STAGE.applied || entry.application === "keep") return null
    const { sentPaperId } = entry.application
    if (!sentPaperId) return null
    const [paper] = await tx.db
      .select({ id: papers.id })
      .from(papers)
      .where(
        and(eq(papers.id, sentPaperId), eq(papers.userId, tx.userId), isNull(papers.deletedAt)),
      )
    return paper ? null : { code: "not_found" }
  },
  refuseNext: refuseDuplicate,
  writes(tx, before, next) {
    // The writes go out as one statement, so each new job of a batch adds its place in it.
    let added = 0
    return [...next.values()].flatMap((row) => {
      const values = jobValues(row)
      return [
        tx.db
          .insert(jobs)
          .values({
            id: row.id,
            userId: tx.userId,
            version: 1,
            number: row.number > 0 ? row.number : nextNumber(tx, added++),
            createdAt: dateFromInstant(row.createdAt),
            ...values,
          })
          .onConflictDoUpdate({
            target: jobs.id,
            set: { ...values, version: sql`${jobs.version} + 1`, updatedAt: sql`now()` },
            setWhere: eq(jobs.userId, tx.userId),
          }),
        ...stepWrites(tx, row),
        ...roundWrites(tx, row),
        ...sentCvWrites(tx, before.get(row.id) ?? null, row),
      ]
    })
  },
}

/** The person's next job number. Numbers are never reused, so retired jobs count. */
const nextNumber = (tx: Tx, offset: number) =>
  sql<number>`(select coalesce(max(${jobs.number}), 0) + ${1 + offset} from ${jobs} where ${jobs.userId} = ${tx.userId})`

/** W5.10: a new job whose link is already on the board refuses with the existing job. */
async function refuseDuplicate(tx: Tx, before: Slice<Job>, next: Slice<Job>) {
  const added = new Set<string>()
  for (const row of next.values()) {
    const key = before.has(row.id) ? null : canonicalKeyOf(row.url)
    if (!key) continue
    if (added.has(key)) {
      return {
        code: "schema",
        path: "input.jobs",
        message: "Two jobs in one add share a link.",
      } as const
    }
    added.add(key)
    const existing = await findByKey(tx, key)
    if (existing) return { code: "duplicate", existing: { id: existing.id } } as const
  }
  return null
}

/** The live job with this duplicate key, for W5.10's card. */
export async function findByKey(tx: Tx, key: string) {
  const [row] = await tx.db
    .select({
      id: jobs.id,
      number: jobs.number,
      role: jobs.role,
      company: jobs.company,
      stage: jobs.stage,
    })
    .from(jobs)
    .where(and(eq(jobs.userId, tx.userId), eq(jobs.canonicalKey, key), isNull(jobs.deletedAt)))
    .limit(1)
  return row ?? null
}

/**
 * Freezes the sent CV the first time a job points to a new snapshot id. The id comes from the
 * command id, so a replayed undo of an undo finds the copy already there.
 */
function sentCvWrites(tx: Tx, before: Job | null, row: Job): SQLWrapper[] {
  const { sentSnapshotId: id, sentPaperId } = row
  if (!id || !sentPaperId || before?.sentSnapshotId === id) return []
  const source = tx.db
    .select({
      id: sql<string>`${id}::uuid`.as("id"),
      paperId: papers.id,
      userId: papers.userId,
      kind: sql<"sent">`'sent'`.as("kind"),
      version: papers.docVersion,
      doc: papers.doc,
      createdAt: sql<Date>`now()`.as("created_at"),
    })
    .from(papers)
    .where(and(eq(papers.id, sentPaperId), eq(papers.userId, tx.userId), isNull(papers.deletedAt)))
  return [tx.db.insert(paperSnapshots).select(source).onConflictDoNothing()]
}

/** Upserts the job's steps and deletes the ones it no longer has. */
function stepWrites(tx: Tx, row: Job): SQLWrapper[] {
  const keep = row.steps.map((s) => s.id)
  return [
    tx.db
      .delete(jobSteps)
      .where(
        and(
          eq(jobSteps.jobId, row.id),
          keep.length > 0 ? notInArray(jobSteps.id, keep) : undefined,
        ),
      ),
    ...row.steps.map((step) => {
      const values = {
        position: step.position,
        template: step.template,
        label: step.label,
        done: step.done,
        seededFor: step.seededFor,
      }
      return tx.db
        .insert(jobSteps)
        .values({ id: step.id, jobId: row.id, userId: tx.userId, ...values })
        .onConflictDoUpdate({ target: jobSteps.id, set: values })
    }),
  ]
}

function roundWrites(tx: Tx, row: Job): SQLWrapper[] {
  const keep = row.interviews.map((i) => i.id)
  return [
    tx.db
      .delete(jobInterviews)
      .where(
        and(
          eq(jobInterviews.jobId, row.id),
          keep.length > 0 ? notInArray(jobInterviews.id, keep) : undefined,
        ),
      ),
    ...row.interviews.map((round) => {
      const values = {
        round: round.round,
        startsAt: maybeDate(round.startsAt),
        endsAt: maybeDate(round.endsAt),
        place: round.place,
        withWhom: round.with,
      }
      return tx.db
        .insert(jobInterviews)
        .values({ id: round.id, jobId: row.id, userId: tx.userId, ...values })
        .onConflictDoUpdate({ target: jobInterviews.id, set: values })
    }),
  ]
}

/** A job as a fixture states it, with dates already resolved against a day. */
export const SeedJob = z.strictObject({
  number: z.number().int().positive(),
  stage: StageId,
  role: z.string().min(1),
  company: z.string().min(1),
  deadline: LocalDate.nullable().default(null),
  url: z.string().nullable().default(null),
  appliedOn: LocalDate.nullable().default(null),
  followUpOn: LocalDate.nullable().default(null),
  replyBy: LocalDate.nullable().default(null),
  closedOn: LocalDate.nullable().default(null),
  closeReason: CloseReason.nullable().default(null),
  notNowSince: LocalDate.nullable().default(null),
  notNowWhy: z.enum(NOT_NOW_WHY).nullable().default(null),
  cvPaperId: z.uuid().nullable().default(null),
  sentPaperId: z.uuid().nullable().default(null),
  offerTerms: z.string().nullable().default(null),
  offerStartsOn: LocalDate.nullable().default(null),
  note: z.string().default(""),
  steps: z
    .array(
      z.strictObject({
        template: z.enum(STEP_TEMPLATES as [StepTemplate, ...StepTemplate[]]).nullable(),
        label: z.string().nullable(),
        done: z.boolean(),
        seededFor: StageId.nullable(),
      }),
    )
    .default([]),
  rounds: z
    .array(
      z.strictObject({
        round: z.number().int().positive(),
        startsAt: Instant,
        endsAt: Instant.nullable().default(null),
        place: z.string().nullable().default(null),
        with: z.string().nullable().default(null),
      }),
    )
    .default([]),
  createdAt: Instant,
  stageEnteredAt: Instant,
  lastActivityAt: Instant,
})
export type SeedJob = z.input<typeof SeedJob>

/**
 * Writes fixture jobs as they would stand after their history, which no command can replay
 * with past timestamps. Only tests and the dev seed route call it.
 */
export async function insertJobs(tx: Tx, seeds: readonly SeedJob[]): Promise<string[]> {
  const ids: string[] = []
  for (const input of seeds) {
    const seed = SeedJob.parse(input)
    const id = crypto.randomUUID()
    const { rounds, steps, createdAt, stageEnteredAt, lastActivityAt, ...facts } = seed
    await tx.db.insert(jobs).values({
      id,
      userId: tx.userId,
      version: 1,
      ...facts,
      createdAt: dateFromInstant(createdAt),
      stageEnteredAt: dateFromInstant(stageEnteredAt),
      lastActivityAt: dateFromInstant(lastActivityAt),
    })
    for (const round of rounds) {
      await tx.db.insert(jobInterviews).values({
        id: crypto.randomUUID(),
        jobId: id,
        userId: tx.userId,
        round: round.round,
        startsAt: dateFromInstant(round.startsAt),
        endsAt: round.endsAt ? dateFromInstant(round.endsAt) : null,
        place: round.place,
        withWhom: round.with,
      })
    }
    if (steps.length > 0) {
      await tx.db.insert(jobSteps).values(
        steps.map((step, position) => ({
          id: crypto.randomUUID(),
          jobId: id,
          userId: tx.userId,
          position,
          ...step,
        })),
      )
    }
    ids.push(id)
  }
  return ids
}

/** `POST /api/dev/jobs`, mounted outside staging and production so `pnpm seed` can write fixtures. */
export function devJobRoutes(deps: ApiDeps): Hono {
  const api = new Hono()
  api.post("/dev/jobs", async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return c.json({ code: "unauthenticated" }, 401)
    const body = z
      .strictObject({ jobs: z.array(SeedJob) })
      .safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ code: "schema", message: body.error.message }, 400)
    const ids = await withUserTx(deps.db, userId, crypto.randomUUID() as CommandId, async (tx) => {
      const created = await insertJobs(tx, body.data.jobs)
      await tx.db
        .update(userClock)
        .set({ boardVersion: tx.boardVersion + 1 })
        .where(eq(userClock.userId, userId))
      return created
    })
    return c.json({ jobIds: ids })
  })
  return api
}
