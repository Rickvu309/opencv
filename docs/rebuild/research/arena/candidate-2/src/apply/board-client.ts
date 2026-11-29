/**
 * The client snapshot rule, as pure functions the browser and the G2c harness both run.
 *
 * Plan rule (02 L187): apply a snapshot only if snapshot.boardVersion >= acked and nothing is pending.
 * Two gaps in that rule, fixed here:
 *  1. Gap detection. An ack carries only the jobs THAT command changed. If a Coach write bumped the
 *     counter between two of the person's commands, `ack.boardVersion` jumps by more than 1 and the cache
 *     silently misses the Coach's change. Acks therefore carry `prevBoardVersion`; a mismatch forces a refetch.
 *  2. Drafts. The "pending Applied" card of W5.18 is not a command yet, so it is not covered by "no command
 *     pending". Drafts live in an overlay that snapshots never touch.
 */
import type { JobId } from "../core/ids";
import type { BoardSnapshot, JobCard } from "./job";
import type { StageEntry } from "./stages";

export interface BoardCache { readonly jobs: readonly JobCard[]; readonly acked: number; readonly pending: number; readonly stale: boolean }
export interface Draft { readonly jobId: JobId; readonly to: StageEntry["to"] }
export interface Ack { readonly changed: readonly JobCard[]; readonly boardVersion: number; readonly prevBoardVersion: number }

export type SnapshotDecision = "apply" | "drop";

export function decideSnapshot(cache: BoardCache, snap: BoardSnapshot): SnapshotDecision {
  return snap.boardVersion >= cache.acked && cache.pending === 0 ? "apply" : "drop";
}

export function applyAck(cache: BoardCache, ack: Ack): BoardCache {
  const byId = new Map(cache.jobs.map((j) => [j.id, j] as const));
  for (const j of ack.changed) byId.set(j.id, j);
  const contiguous = ack.prevBoardVersion === cache.acked;
  return { jobs: [...byId.values()], acked: ack.boardVersion, pending: Math.max(0, cache.pending - 1), stale: cache.stale || !contiguous };
}

/** What the board draws: confirmed cache, then drafts on top. Dropping a snapshot never removes a draft. */
export function viewOf(cache: BoardCache, drafts: readonly Draft[]): readonly JobCard[] {
  const to = new Map(drafts.map((d) => [d.jobId, d.to] as const));
  return cache.jobs.map((j) => (to.has(j.id) ? { ...j, stage: to.get(j.id) ?? j.stage } : j));
}
