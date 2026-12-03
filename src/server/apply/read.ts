import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm"
import { Hono } from "hono"
import type { Board, BoardCard } from "../../domain/apply/job.ts"
import { STAGE } from "../../domain/apply/stages.ts"
import type { UserId } from "../../domain/ids.ts"
import { type Instant, type LocalDate, instantFromDate, systemClock } from "../../domain/time.ts"
import type { Db } from "../db/client.ts"
import { jobInterviews, jobs } from "../db/schema/apply.ts"
import { receipts, userClock } from "../db/schema/core.ts"
import { papers } from "../db/schema/paper.ts"
import type { ApiDeps } from "../registry/http.ts"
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

      const cards: BoardCard[] = rows.map(({ cvPaperId, cvTitle, ...r }) => ({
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
        cv: cvPaperId === null ? null : cvTitle === null ? { deleted: true } : { title: cvTitle },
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

/** The W5.19 banner's dismiss and "See them": the sweep moves stop showing. */
export async function markMovesSeen(db: Db, userId: UserId, receiptIds: readonly string[]) {
  if (receiptIds.length === 0) return
  await db
    .update(receipts)
    .set({ seenAt: sql`now()` })
    .where(and(eq(receipts.userId, userId), inArray(receipts.id, [...receiptIds])))
}

export function boardRoutes(deps: ApiDeps): Hono {
  const api = new Hono()

  // Loading the board sweeps first, in its own transaction, so the read itself never writes.
  api.post("/reads/board.read", async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return c.json({ code: "unauthenticated" }, 401)
    await sweepQuiet(deps.db, userId, systemClock().now)
    return c.json(await readBoard(deps.db, userId))
  })

  api.post("/board/seen", async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return c.json({ code: "unauthenticated" }, 401)
    const body = (await c.req.json().catch(() => null)) as { receiptIds?: unknown } | null
    const ids = Array.isArray(body?.receiptIds) ? body.receiptIds : null
    if (!ids?.every((id) => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id))) {
      return c.json({ code: "schema", path: "receiptIds", message: "Expected receipt ids." }, 400)
    }
    await markMovesSeen(deps.db, userId, ids as string[])
    return c.body(null, 204)
  })

  return api
}
