import type { Actor, Effect } from "../change/index.ts";
import type { IdSource, JobId } from "../ids.ts";
import type { Refusal, Result } from "../result.ts";
import { type Clock, type LocalDate, daysBetween, localDateOf } from "../time.ts";
import type { Job, JobCard, StageEntry } from "./job.ts";
import { CLOSES_SOON_DAYS, QUIET_STAMP_DAYS, QUIET_SWEEP_DAYS, type Stage, stageDef } from "./stages.ts";

/**
 * Entering a stage: requirements and effects. Any stage to any stage is legal.
 * - not_now: notNow = { since: today, why: actor.kind === "system" ? "quiet" : "person" }
 * - applied: application from entry, or kept; snapshot effect for the sent Paper; "send_application" step done
 * - interview / offer: seed steps once (only if no step has seededFor === stage)
 * - closed: closure = { closedOn: today, reason }
 * Facts of other stages are kept, so a backward move loses nothing.
 * Moving to the stage the job is already in returns the job unchanged (idempotent: no receipt).
 */
export function reduceMove(
  job: Job,
  entry: StageEntry,
  actor: Actor,
  clock: Clock,
  ids: IdSource,
): Result<{ readonly job: Job; readonly effects: readonly Effect[] }, Refusal> {
  // TODO:
  // if (entry.to === job.stage) return ok({ job, effects: [] })
  // if (entry.to === "applied" && entry.application === "keep" && !job.application)
  //   return err({ code: "invalid", path: "entry.application", message: "first application needs a date" })
  // effects: applied with sentPaperId -> { kind: "paper.snapshot", paperId, snapshotId: ids.next(), purpose: "sent" }
  void job;
  void entry;
  void actor;
  void clock;
  void ids;
  throw new Error("not implemented");
}

export function quietDays(job: Pick<Job, "lastActivityAt">, clock: Clock): number {
  return daysBetween(localDateOf(job.lastActivityAt, clock.zone), clock.today);
}

/**
 * Jobs the sweep moves now. Reads current state only, so a second sweep finds nothing.
 * The sweep's CommandId is derived from (jobId, local date of lastActivityAt), so two replicas
 * sweeping the same job at once collide on the receipts unique index instead of double-moving.
 */
export function quietSweepCandidates(jobs: readonly Job[], clock: Clock): readonly JobId[] {
  return jobs
    .filter((j) => j.deletedAt === null && stageDef(j.stage).quietTracked && quietDays(j, clock) >= QUIET_SWEEP_DAYS)
    .map((j) => j.id);
}

export type Stamp =
  | { readonly kind: "closes_in"; readonly days: number } // 0 renders "Closes today"
  | { readonly kind: "deadline_passed" }
  | { readonly kind: "quiet_for"; readonly days: number; readonly movesInDays: number | null } // movesIn shown from day 21
  | { readonly kind: "interview_in"; readonly days: number }
  | { readonly kind: "reply_in"; readonly days: number }
  | { readonly kind: "offer" }
  | { readonly kind: "closed" };

export function stampFor(card: JobCard, clock: Clock): Stamp | null {
  // TODO: maybe: deadline within CLOSES_SOON_DAYS -> closes_in, past -> deadline_passed,
  //       else quiet >= QUIET_STAMP_DAYS -> quiet_for. applied: quiet_for.
  //       interview: interview_in from nextInterviewAt. offer: reply_in or offer. closed: closed.
  void card;
  void clock;
  void CLOSES_SOON_DAYS;
  void QUIET_STAMP_DAYS;
  throw new Error("not implemented");
}

/**
 * "Needs you next": earliest dated item for the stage (stageDef(stage).datedBy), then
 * lastActivityAt desc, then number desc. Not now and Closed sort by their date desc.
 * Pending (optimistic) jobs sort first in their column. No stored position exists.
 */
export function orderColumn(stage: Stage, cards: readonly JobCard[], today: LocalDate): readonly JobCard[] {
  void stage;
  void cards;
  void today;
  throw new Error("not implemented");
}
