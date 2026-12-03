import { z } from "zod"
import type { CommandContext } from "../change/index.ts"
import { type Refusal, type Result, err, ok } from "../result.ts"
import { LocalDate, addDays } from "../time.ts"
import type { BoardCard, Job, Step } from "./job.ts"
import { CloseReason, FOLLOW_UP_DAYS, STAGE, type StageId, stageSpec } from "./stages.ts"

/**
 * What entering a stage needs. Any stage can follow any other. Not now takes nothing: the
 * actor decides whether the person or the quiet sweep sent it there.
 */
export const StageEntry = z.discriminatedUnion("to", [
  z.strictObject({ to: z.literal(STAGE.not_now) }),
  z.strictObject({ to: z.literal(STAGE.maybe) }),
  z.strictObject({
    to: z.literal(STAGE.applied),
    application: z.union([
      z.literal("keep"),
      z.strictObject({ appliedOn: LocalDate, sentPaperId: z.uuid().nullable() }),
    ]),
  }),
  z.strictObject({ to: z.literal(STAGE.interview) }),
  z.strictObject({ to: z.literal(STAGE.offer) }),
  z.strictObject({ to: z.literal(STAGE.closed), reason: CloseReason.nullable() }),
])
export type StageEntry = z.infer<typeof StageEntry>

/**
 * Moves a job and applies the entered stage's effects. Moving to the current stage changes
 * nothing, except that a closed job takes a newly given close reason.
 */
export function reduceMove(job: Job, entry: StageEntry, ctx: CommandContext): Result<Job, Refusal> {
  if (job.stage === entry.to) {
    const reason = entry.to === STAGE.closed ? entry.reason : null
    return ok(reason && reason !== job.closeReason ? { ...job, closeReason: reason } : job)
  }
  const { now, today } = ctx.clock
  const person = ctx.actor.kind !== "system"
  let next: Job = {
    ...job,
    stage: entry.to,
    stageEnteredAt: now,
    lastActivityAt: person ? now : job.lastActivityAt,
  }

  switch (entry.to) {
    case STAGE.not_now:
      next = { ...next, notNowSince: today, notNowWhy: person ? "person" : "quiet" }
      break
    case STAGE.applied:
      if (entry.application === "keep") {
        if (!job.appliedOn) return err({ code: "forbidden", reason: "no_application" })
      } else {
        const { appliedOn, sentPaperId } = entry.application
        next = {
          ...next,
          appliedOn,
          sentPaperId,
          sentSnapshotId: sentPaperId ? ctx.ids.next<string>() : null,
          followUpOn: addDays(appliedOn, FOLLOW_UP_DAYS),
          steps: next.steps.map((s) =>
            s.template === "send_application" ? { ...s, done: true } : s,
          ),
        }
      }
      break
    case STAGE.closed:
      next = { ...next, closedOn: today, closeReason: entry.reason }
      break
    default:
      break
  }
  return ok({ ...next, steps: seedSteps(next.steps, entry.to, ctx) })
}

/** Appends a stage's template steps the first time a job enters it. */
export function seedSteps(
  steps: readonly Step[],
  stage: StageId,
  ctx: Pick<CommandContext, "ids">,
): readonly Step[] {
  const { seed } = stageSpec(stage)
  if (seed.length === 0 || steps.some((s) => s.seededFor === stage)) return steps
  const start = steps.reduce((max, s) => Math.max(max, s.position), -1) + 1
  return [
    ...steps,
    ...seed.map((template, i) => ({
      id: ctx.ids.next<string>(),
      position: start + i,
      template,
      label: null,
      done: false,
      seededFor: stage,
    })),
  ]
}

/**
 * The same move on a board card, for the browser's optimistic update. A card carries only
 * the facts the board draws, so the job it stands for has no steps or notes.
 */
export function moveCard(
  card: BoardCard,
  entry: StageEntry,
  ctx: CommandContext,
): Result<BoardCard, Refusal> {
  const job: Job = {
    ...card,
    deletedAt: null,
    url: null,
    sentPaperId: null,
    sentSnapshotId: null,
    offerTerms: null,
    offerStartsOn: null,
    notNowWhy: null,
    note: "",
    steps: [],
    interviews: [],
  }
  const moved = reduceMove(job, entry, ctx)
  if (!moved.ok) return moved
  if (moved.value === job) return ok(card)
  const { stage, appliedOn, followUpOn, closedOn, closeReason, notNowSince } = moved.value
  const { stageEnteredAt, lastActivityAt } = moved.value
  return ok({
    ...card,
    stage,
    appliedOn,
    followUpOn,
    closedOn,
    closeReason,
    notNowSince,
    stageEnteredAt,
    lastActivityAt,
  })
}
