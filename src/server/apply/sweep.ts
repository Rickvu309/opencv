import { and, eq, inArray, isNull } from "drizzle-orm"
import { PgBoss } from "pg-boss"
import type { Actor } from "../../domain/change/index.ts"
import { QUIET_MOVE_DAYS, QUIET_STAGE_IDS, STAGE } from "../../domain/apply/stages.ts"
import { type UserId, deriveCommandId } from "../../domain/ids.ts"
import {
  DEFAULT_ZONE,
  type Instant,
  Zone,
  clockAt,
  daysBetween,
  instantFromDate,
  localDateOf,
  systemClock,
} from "../../domain/time.ts"
import type { Db } from "../db/client.ts"
import { user } from "../db/schema/account.ts"
import { jobs } from "../db/schema/apply.ts"
import { userClock } from "../db/schema/core.ts"
import { withUserTx } from "../db/user-tx.ts"
import { dispatchInTx } from "../registry/dispatch.ts"

export const SWEEP_JOB = "quiet_sweep"

export async function zoneOf(db: Db, userId: UserId): Promise<Zone> {
  const [row] = await db.select({ timeZone: user.timeZone }).from(user).where(eq(user.id, userId))
  const parsed = Zone.safeParse(row?.timeZone)
  return parsed.success ? parsed.data : DEFAULT_ZONE
}

/**
 * Moves each Maybe? or Applied job with 30 or more quiet days to Not now, as the System
 * actor, at most once per local day. Each move's command id comes from the job and the day
 * its quiet period started, so two replicas sweeping at once write once.
 */
export async function sweepQuiet(db: Db, userId: UserId, now: Instant): Promise<number> {
  const clock = clockAt(now, await zoneOf(db, userId))
  const sweepId = deriveCommandId({ kind: SWEEP_JOB, userId, day: clock.today })
  return withUserTx(db, userId, sweepId, async (tx) => {
    const [state] = await tx.db
      .select({ lastSweptOn: userClock.lastSweptOn })
      .from(userClock)
      .where(eq(userClock.userId, userId))
    if (state?.lastSweptOn && state.lastSweptOn >= clock.today) return 0

    const candidates = await tx.db
      .select({ id: jobs.id, lastActivityAt: jobs.lastActivityAt })
      .from(jobs)
      .where(
        and(eq(jobs.userId, userId), isNull(jobs.deletedAt), inArray(jobs.stage, QUIET_STAGE_IDS)),
      )
    const actor: Actor = { kind: "system", userId, job: SWEEP_JOB }
    let locked = tx
    let moved = 0
    for (const job of candidates) {
      const quietStart = localDateOf(instantFromDate(job.lastActivityAt), clock.zone)
      if (daysBetween(quietStart, clock.today) < QUIET_MOVE_DAYS) continue
      const res = await dispatchInTx(
        locked,
        "job.move",
        {
          commandId: deriveCommandId({ kind: SWEEP_JOB, jobId: job.id, quietStart }),
          input: { jobId: job.id, entry: { to: STAGE.not_now } },
        },
        actor,
        clock,
      )
      if (!res.ok || res.value.replayed) continue
      moved += 1
      locked = { ...locked, boardVersion: res.value.response.board.version }
    }
    await tx.db
      .update(userClock)
      .set({ lastSweptOn: clock.today })
      .where(eq(userClock.userId, userId))
    return moved
  })
}

/** Everyone with a job the sweep could move. */
export async function sweepEveryone(db: Db, now: Instant): Promise<number> {
  const people = await db
    .selectDistinct({ userId: jobs.userId })
    .from(jobs)
    .where(and(isNull(jobs.deletedAt), inArray(jobs.stage, QUIET_STAGE_IDS)))
  let moved = 0
  for (const { userId } of people) moved += await sweepQuiet(db, userId as UserId, now)
  return moved
}

const QUEUE = "apply-quiet-sweep"

/** The daily pg-boss job, five minutes after midnight in Ho Chi Minh City. Board loads cover other zones. */
export async function startQuietSweep(url: string, db: Db): Promise<() => Promise<void>> {
  const boss = new PgBoss(url)
  boss.on("error", (error) => console.error("pg-boss", error))
  await boss.start()
  await boss.createQueue(QUEUE)
  await boss.schedule(QUEUE, "5 0 * * *", null, { tz: DEFAULT_ZONE })
  await boss.work(QUEUE, async () => {
    const moved = await sweepEveryone(db, systemClock().now)
    console.log(`quiet sweep: moved ${moved}`)
  })
  return () => boss.stop({ graceful: true })
}
