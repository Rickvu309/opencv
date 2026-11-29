/**
 * USAGE 2: Apply. Stages from one table, deterministic order, deterministic sweep id, the snapshot rule.
 *
 * README
 *   - `STAGES` is the vocabulary. UI labels, the Move-to rail, the tool schema and the landing tokens read it.
 *   - Column order is a pure function of cards; nothing is stored.
 *   - A board refetch is accepted by `decideSnapshot`; a command ack by `applyAck`; drafts (the W5.18 dialog) overlay via `viewOf`.
 */
import { UserId } from "../core/ids";
import { daysBetween, LocalDate } from "../core/time";
import { STAGE_ORDER, STAGES, StageEntry, applyAck, decideSnapshot, orderColumn, stampOf, sweepCommandId, viewOf, type BoardCache, type BoardSnapshot, type Job } from "../apply";

// call site 1: render the board columns and the Move-to rail from the table
export function columns(cache: BoardCache, snapshotJobs: BoardSnapshot["jobs"]) {
  return STAGE_ORDER.map((id) => ({ id, label: STAGES[id].label.message, cards: orderColumn(snapshotJobs.filter((j) => j.stage === id)) }));
}

// call site 2: the browser's reaction to a drop on the Applied pill, a refetch, then the dialog's confirm
export function onRefetch(cache: BoardCache, snap: BoardSnapshot): BoardCache {
  return decideSnapshot(cache, snap) === "apply" ? { jobs: snap.jobs, acked: snap.boardVersion, pending: 0, stale: false } : { ...cache, stale: true };
}
export function onAck(cache: BoardCache, changed: BoardSnapshot["jobs"], v: number, prev: number): BoardCache {
  return applyAck(cache, { changed, boardVersion: v, prevBoardVersion: prev }); // .stale === true when a Coach write slipped between two acks
}
export const draftView = (cache: BoardCache, jobId: Job["id"]) => viewOf(cache, [{ jobId, to: "applied" }]);

// call site 3: parse an entry from the wire; time and the sweep id
export const entry = StageEntry.parse({ to: "applied", appliedOn: LocalDate.parse("2026-11-29"), sentPaperId: null });
export const sweepId = (u: UserId, today: LocalDate) => sweepCommandId(u, today); // "sweep:<user>:<date>" -> once per user per local day
export const closesIn = (j: Job, today: LocalDate) => stampOf(j, today);
export const daysLeft = (today: LocalDate, deadline: LocalDate) => daysBetween(today, deadline);
