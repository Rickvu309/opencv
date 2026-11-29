import type { Actor, AggregateRow, CommandEnvelope, Receipt, Slice, Touched } from "../../domain/change/index.ts";
import type { CommandName } from "../../domain/registry.ts";
import type { ReceiptId, RunId, UserId } from "../../domain/ids.ts";
import type { Refusal, Result } from "../../domain/result.ts";
import type { Tx } from "../db/index.ts";

/**
 * How the kernel loads and saves one aggregate kind. Implemented once per aggregate
 * (server/apply/repo.ts for jobs, server/paper/repo.ts for paper meta). Every query filters by
 * tx.userId, so another user's id loads as missing and refuses not_found.
 */
export interface Repository<A extends AggregateRow> {
  load(tx: Tx, ids: readonly string[]): Promise<Slice<A>>;
  /** Insert rows absent from `before`, update the rest, bump `version`. Children diffed by id. */
  save(tx: Tx, before: Slice<A>, after: Slice<A>): Promise<void>;
  /** Apply aggregates bump board_version; paper bumps it only when a job links the paper. */
  touchesBoard(tx: Tx, touched: readonly Touched[]): Promise<boolean>;
}

export type Dispatched = {
  readonly receipt: Receipt;
  /** True when this CommandId was already applied: the stored receipt is returned unchanged. */
  readonly replayed: boolean;
  readonly board: { readonly version: number; readonly prev: number } | null;
};

/**
 * THE door for every change to user rows. Person (HTTP), Coach (tool), approval, sweep and undo
 * all call this. Nothing else writes `jobs`, `job_steps`, `job_interviews`, `papers` meta columns,
 * `user` preferences or `waitlist`.
 *
 *   1. parse envelope.input with the command's zod schema -> invalid (400 with a field path)
 *   2. receipts lookup by (userId, commandId):
 *        same inputHash  -> return { receipt, replayed: true }
 *        other inputHash -> idempotency_mismatch (422)
 *   3. withUserTx lock (caller already holds it: dispatch takes a Tx)
 *   4. command.coach.tool === "never" && actor.kind === "coach" -> forbidden
 *   5. slice = repo.load(locate(input)); check envelope.expect versions -> out_of_date
 *   6. outcome = command.run(slice, input, { clock, ids: idSourceFor(commandId), actor })
 *   7. touched = diffRow over every key of outcome.next; nothing touched -> receipt with [] (still stored, for replay)
 *   8. repo.save; execute outcome.effects; bump board_version if repo.touchesBoard
 *   9. insert receipt; publish(tx, pulse board) ; commit is the caller's
 *
 * Idempotent by CommandId, crash-safe because receipt and rows commit together.
 */
export async function dispatch(tx: Tx, name: CommandName, envelope: CommandEnvelope, actor: Actor): Promise<Result<Dispatched, Refusal>> {
  void tx;
  void name;
  void envelope;
  void actor;
  throw new Error("not implemented");
}

/**
 * receipt.undo: planUndo over the receipt's touched rows, written as a new command whose
 * CommandId the caller provides (the toast's click, or deriveCommandId for a run undo).
 * Refuses forbidden when mayUndo(actor, receipt) is false, changed_since when any path moved.
 */
export async function undoReceipt(tx: Tx, receiptId: ReceiptId, envelope: Omit<CommandEnvelope, "input">, actor: Actor): Promise<Result<Dispatched, Refusal>> {
  void tx;
  void receiptId;
  void envelope;
  void actor;
  throw new Error("not implemented");
}

/**
 * "Undo changes" on a run card. One entry point for a run that touched rows AND Papers:
 *   - receipts of the run, newest first, each through undoReceipt (a refusal is reported, not fatal)
 *   - for each Paper the run changed: server/paper resolve({ runId }, "revert")
 * Each part is idempotent, so a double click or a retry after a crash converges.
 */
export type RunUndoReport = {
  readonly undone: readonly ReceiptId[];
  readonly skipped: readonly { readonly receiptId: ReceiptId; readonly refusal: Refusal }[];
  readonly papersReverted: number;
};
export async function undoRun(userId: UserId, runId: RunId, actor: Actor): Promise<RunUndoReport> {
  void userId;
  void runId;
  void actor;
  throw new Error("not implemented");
}
