import type { CommandId, JobId, ReceiptId } from "../ids.ts";
import type { JobCard } from "./job.ts";

/**
 * What board.read returns. `version` is the per-user board clock, bumped in the same
 * transaction as every write to an Apply aggregate and to a Paper that a job links
 * (rename, delete), since both change what a card shows.
 */
export type BoardSnapshot = {
  readonly version: number;
  readonly cards: readonly JobCard[];
  /** Sweep receipts the person has not dismissed: W5.19's banner. */
  readonly unseenSweep: readonly ReceiptId[];
};

/** Returned by every command that touched Apply. `prev` lets the client detect a write it did not see. */
export type BoardAck = { readonly version: number; readonly prev: number; readonly cards: readonly (JobCard | { readonly id: JobId; readonly removed: true })[] };

/**
 * The browser's board state. Pure, so the G2c harness and the web cache run the same code.
 *
 *   confirmed: last state the server vouched for, at version `acked`
 *   pending:   commands sent in order (one TanStack mutation scope), not yet acked
 *   view:      confirmed with every pending command's optimistic patch applied
 */
export type BoardState = {
  readonly acked: number;
  readonly confirmed: ReadonlyMap<JobId, JobCard>;
  readonly pending: readonly { readonly commandId: CommandId; readonly patch: ReadonlyMap<JobId, JobCard | null> }[];
  readonly refetchWhenIdle: boolean;
};

export type SnapshotDecision = "apply" | "drop_and_refetch_when_idle";

/**
 * The snap-back rule, the only one:
 *   apply a snapshot iff snapshot.version >= acked AND no command is pending.
 * Otherwise drop it and refetch once the queue drains. A card can therefore never show a
 * stage the server has not confirmed or the person has not just asked for.
 */
export function decideSnapshot(state: BoardState, snapshot: Pick<BoardSnapshot, "version">): SnapshotDecision {
  return snapshot.version >= state.acked && state.pending.length === 0 ? "apply" : "drop_and_refetch_when_idle";
}

/**
 * On a command's ack: fold its cards into `confirmed`, drop it from `pending`, set acked.
 * If ack.prev !== state.acked, someone else wrote in between (the Coach, the sweep, another
 * tab): mark refetchWhenIdle, because the ack carries only this command's cards.
 */
export function onAck(state: BoardState, commandId: CommandId, ack: BoardAck): BoardState {
  void state;
  void commandId;
  void ack;
  throw new Error("not implemented");
}

/** A server pulse said the board moved to `version`. Refetch only if newer than what we hold. */
export function onPulse(state: BoardState, version: number): BoardState {
  return version > state.acked ? { ...state, refetchWhenIdle: true } : state;
}

/** On failure: drop the command's patch. The view recomputes, so the card animates back. */
export function onFail(state: BoardState, commandId: CommandId): BoardState {
  return { ...state, pending: state.pending.filter((p) => p.commandId !== commandId) };
}

export function view(state: BoardState): ReadonlyMap<JobId, JobCard> {
  void state;
  throw new Error("not implemented");
}
