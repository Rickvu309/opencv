import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm"
import { Hono } from "hono"
import { type JobReceipt, jobActivity } from "../../domain/apply/activity.ts"
import type { Board, BoardCard, CvChoice, JobDetail } from "../../domain/apply/job.ts"
import type { Touched } from "../../domain/change/index.ts"
import { STAGE } from "../../domain/apply/stages.ts"
import { z } from "zod"
import { ReceiptId, type UserId } from "../../domain/ids.ts"
import { type Instant, type LocalDate, instantFromDate, systemClock } from "../../domain/time.ts"
import type { Db } from "../db/client.ts"
import { jobInterviews, jobs } from "../db/schema/apply.ts"
import { receipts, userClock } from "../db/schema/core.ts"
import { papers } from "../db/schema/paper.ts"
import { userRead } from "../db/user-tx.ts"
import type { ApiDeps } from "../registry/http.ts"
import { jobRepository } from "./jobs.ts"
import { SWEEP_JOB, sweepQuiet, zoneOf } from "./sweep.ts"

/**
 * `board.read`: every live job as a card, the board version they belong to, and the sweep
 * moves the person has not seen. One read-only snapshot, so the version matches the cards.
 */
export async function readBoard(db: Db, userId: UserId): Promise<Board> {
  return db.transaction(
    async (t) => {
      const [clock] = await t
        .select({ version: userClock.boardVersion })
        .from(userClock)
        .where(eq(userClock.userId, userId))
      const rows = await t
        .select({
          id: jobs.id,
          version: jobs.version,
          number: jobs.number,
          stage: jobs.stage,
          role: jobs.role,
          company: jobs.company,
          deadline: jobs.deadline,
          appliedOn: jobs.appliedOn,
          followUpOn: jobs.followUpOn,
          replyBy: jobs.replyBy,
          closedOn: jobs.closedOn,
          closeReason: jobs.closeReason,
          notNowSince: jobs.notNowSince,
          createdAt: jobs.createdAt,
          stageEnteredAt: jobs.stageEnteredAt,
          lastActivityAt: jobs.lastActivityAt,
          cvPaperId: jobs.cvPaperId,
          cvTitle: papers.title,
        })
        .from(jobs)
        .leftJoin(
          papers,
          and(
            eq(papers.id, jobs.cvPaperId),
            eq(papers.userId, jobs.userId),
            isNull(papers.deletedAt),
          ),
        )
        .where(and(eq(jobs.userId, userId), isNull(jobs.deletedAt)))
      const ids = rows.map((r) => r.id)
      const rounds =
        ids.length === 0
          ? []
          : await t
              .select({
                jobId: jobInterviews.jobId,
                round: jobInterviews.round,
                startsAt: jobInterviews.startsAt,
              })
              .from(jobInterviews)
              .where(inArray(jobInterviews.jobId, ids))
              .orderBy(asc(jobInterviews.round))
      const moves = await t
        .select({
          receiptId: receipts.id,
          jobId: sql<string>`${receipts.response}->'result'->>'jobId'`,
        })
        .from(receipts)
        .where(
          and(
            eq(receipts.userId, userId),
            eq(receipts.command, "job.move"),
            sql`${receipts.actor}->>'job' = ${SWEEP_JOB}`,
            isNull(receipts.seenAt),
          ),
        )
        .orderBy(asc(receipts.createdAt))
      const live = new Set(rows.filter((r) => r.stage === STAGE.not_now).map((r) => r.id))

      const cards: BoardCard[] = rows.map(({ cvTitle, ...r }) => ({
        ...r,
        deadline: r.deadline as LocalDate | null,
        appliedOn: r.appliedOn as LocalDate | null,
        followUpOn: r.followUpOn as LocalDate | null,
        replyBy: r.replyBy as LocalDate | null,
        closedOn: r.closedOn as LocalDate | null,
        notNowSince: r.notNowSince as LocalDate | null,
        createdAt: instantFromDate(r.createdAt),
        stageEnteredAt: instantFromDate(r.stageEnteredAt),
        lastActivityAt: instantFromDate(r.lastActivityAt),
        rounds: rounds
          .filter((round) => round.jobId === r.id)
          .map((round) => ({
            round: round.round,
            startsAt: round.startsAt ? (instantFromDate(round.startsAt) as Instant) : null,
          })),
        cv: r.cvPaperId === null ? null : cvTitle === null ? { deleted: true } : { title: cvTitle },
      }))
      return {
        version: clock?.version ?? 0,
        zone: await zoneOf(t, userId),
        cards,
        quietMoves: moves.filter((m) => live.has(m.jobId)),
      }
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  )
}

/**
 * `job.read`: one live job by its number, with its CV rows and its activity from receipts.
 * Null when the person has no such job.
 */
export async function readJob(db: Db, userId: UserId, number: number): Promise<JobDetail | null> {
  const tx = userRead(db, userId)
  const [row] = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(eq(jobs.userId, userId), eq(jobs.number, number), isNull(jobs.deletedAt)))
  const job = row ? (await jobRepository.load(tx, [row.id])).get(row.id) : undefined
  if (!job) return null

  const paperIds = [job.cvPaperId, job.sentPaperId].filter((id): id is string => id !== null)
  const linked =
    paperIds.length === 0
      ? []
      : await db
          .select({
            id: papers.id,
            title: papers.title,
            updatedAt: papers.updatedAt,
            deletedAt: papers.deletedAt,
          })
          .from(papers)
          .where(and(eq(papers.userId, userId), inArray(papers.id, paperIds)))
  const paper = (id: string | null) => (id ? linked.find((p) => p.id === id) : undefined)
  const cv = paper(job.cvPaperId)
  const sent = paper(job.sentPaperId)

  const touching = await db
    .select({ at: receipts.createdAt, touched: receipts.touched })
    .from(receipts)
    .where(
      and(
        eq(receipts.userId, userId),
        sql`${receipts.touched} @> ${JSON.stringify([{ aggregate: "job", id: job.id }])}::jsonb`,
      ),
    )
    .orderBy(asc(receipts.createdAt))
  const parts: JobReceipt[] = touching.flatMap(({ at, touched }) =>
    (touched as Touched[])
      .filter((t) => t.aggregate === "job" && t.id === job.id)
      .map((t) => ({ at: instantFromDate(at), change: t.change })),
  )

  return {
    job,
    cv:
      job.cvPaperId === null
        ? null
        : cv && !cv.deletedAt
          ? { id: cv.id, title: cv.title, updatedAt: instantFromDate(cv.updatedAt) }
          : { deleted: true },
    sent: sent && job.sentPaperId ? { paperId: job.sentPaperId, title: sent.title } : null,
    activity: jobActivity(parts, job.createdAt),
  }
}

/** The person's live CVs for the W5.15 menu, most recently edited first. */
export async function listCvs(db: Db, userId: UserId): Promise<CvChoice[]> {
  const rows = await db
    .select({ id: papers.id, title: papers.title, updatedAt: papers.updatedAt })
    .from(papers)
    .where(and(eq(papers.userId, userId), eq(papers.kind, "cv"), isNull(papers.deletedAt)))
    .orderBy(desc(papers.updatedAt), desc(papers.id))
  return rows.map((r) => ({ ...r, updatedAt: instantFromDate(r.updatedAt) }))
}

const JobReadInput = z.strictObject({
  input: z.strictObject({ number: z.number().int().positive() }),
})

/** The W5.19 banner's dismiss and "See them": the sweep moves stop showing. */
export async function markMovesSeen(db: Db, userId: UserId, receiptIds: readonly string[]) {
  if (receiptIds.length === 0) return
  await db
    .update(receipts)
    .set({ seenAt: sql`now()` })
    .where(and(eq(receipts.userId, userId), inArray(receipts.id, [...receiptIds])))
}

const SeenBody = z.strictObject({ receiptIds: z.array(ReceiptId) })

export function boardRoutes(deps: ApiDeps): Hono {
  const api = new Hono()

  // Loading the board sweeps first, in its own transaction, so the read itself never writes.
  api.post("/reads/board.read", async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return c.json({ code: "unauthenticated" }, 401)
    await sweepQuiet(deps.db, userId, systemClock().now)
    return c.json(await readBoard(deps.db, userId))
  })

  api.post("/reads/job.read", async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return c.json({ code: "unauthenticated" }, 401)
    const body = JobReadInput.safeParse(await c.req.json().catch(() => null))
    if (!body.success)
      return c.json(
        { code: "schema", path: "input.number", message: "Expected a job number." },
        400,
      )
    const detail = await readJob(deps.db, userId, body.data.input.number)
    return detail ? c.json(detail) : c.json({ code: "not_found" }, 404)
  })

  api.post("/reads/cv.list", async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return c.json({ code: "unauthenticated" }, 401)
    return c.json({ cvs: await listCvs(deps.db, userId) })
  })

  api.post("/board/seen", async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return c.json({ code: "unauthenticated" }, 401)
    const body = SeenBody.safeParse(await c.req.json().catch(() => null))
    if (!body.success) {
      return c.json({ code: "schema", path: "receiptIds", message: "Expected receipt ids." }, 400)
    }
    await markMovesSeen(deps.db, userId, body.data.receiptIds)
    return c.body(null, 204)
  })

  return api
}
