import type { BoardSnapshot, Job, JobCard } from "../../domain/apply/index.ts";
import type { UserId } from "../../domain/ids.ts";
import type { Clock } from "../../domain/time.ts";
import type { Tx } from "../db/index.ts";
import type { Repository } from "../registry/index.ts";

export declare const jobRepository: Repository<Job>;

/**
 * GET /api/board. The sweep is NOT inside the read: a read that writes would make every focus
 * refetch a write transaction, make `/api/reads/*` unsafe as the plan's "read-only diagnostics",
 * and skip users who only use the Coach. Instead:
 *
 *   sweepQuiet(userId)  runs first, in its own transaction, at most once per user per local day
 *                       (user_clock.last_swept_on), from board load, from the Coach's read_board,
 *                       and from a daily pg-boss job for users with quiet-tracked jobs;
 *   readBoard(userId)   is a pure read: { version, cards, unseenSweep }.
 *
 * Sweep moves are ordinary job.move dispatches with actor system and a CommandId derived from
 * (jobId, quiet-since date), so concurrent sweeps on two replicas collide on the receipts index
 * and the second is a replay. A sweep move does not bump lastActivityAt.
 */
export async function sweepQuiet(userId: UserId, clock: Clock): Promise<{ readonly moved: number }> {
  // TODO: withUserTx(userId, "user_clock", async tx => {
  //   if (lastSweptOn === clock.today) return { moved: 0 }
  //   for id of quietSweepCandidates(await loadQuietTracked(tx), clock):
  //     dispatch(tx, "job.move", { commandId: deriveCommandId({ kind: "quiet_sweep", jobId: id, quietSince }), input: { jobId: id, entry: { to: "not_now" } } }, systemActor)
  //   set lastSweptOn })
  void userId;
  void clock;
  throw new Error("not implemented");
}

export async function readBoard(tx: Tx): Promise<BoardSnapshot> {
  void tx;
  throw new Error("not implemented");
}

/** Card projection, joined with the linked Paper's title and deletedAt for the CV chip. */
export function toCard(job: Job, cv: { readonly title: string; readonly deleted: boolean } | null): JobCard {
  void job;
  void cv;
  throw new Error("not implemented");
}
