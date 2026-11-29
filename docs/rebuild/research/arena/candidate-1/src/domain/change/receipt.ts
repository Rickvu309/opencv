import type { CommandId, ReceiptId, RunId, UserId } from "../ids.ts";
import type { Result, Refusal } from "../result.ts";
import type { Clock, Instant } from "../time.ts";
import type { AggregateKind, AggregateRow, Touched } from "./aggregate.ts";
import type { Actor, Slice } from "./command.ts";

/**
 * Written in the same transaction as the change. `touched` is derived (diffRow), so a
 * receipt can never disagree with what the command did. `command_id` is unique per user:
 * a replay returns the stored receipt; the same id with different input hash refuses.
 */
export type Receipt = {
  readonly id: ReceiptId;
  readonly userId: UserId;
  readonly commandId: CommandId;
  readonly inputHash: string;
  readonly command: string;
  readonly actor: Actor;
  readonly runId: RunId | null; // denormalized from actor for "Undo changes" on a run
  readonly touched: readonly Touched[];
  readonly undoes: ReceiptId | null;
  readonly boardVersion: number | null; // set when any Apply aggregate changed
  readonly at: Instant;
};

/**
 * Who may undo what. A person may undo any of their own receipts. The Coach may undo only
 * receipts its own run produced. The system never undoes.
 */
export function mayUndo(actor: Actor, receipt: Receipt): boolean {
  switch (actor.kind) {
    case "person":
    case "coach_approved":
      return actor.userId === receipt.userId;
    case "coach":
      return receipt.runId === actor.runId;
    case "system":
      return false;
  }
}

/**
 * Pure undo plan for one aggregate's part of a receipt.
 * - created: undo retires the row, only if the row still equals what was created (untouched).
 * - updated: undo writes `before` on every touched path, only if every path still reads `after`.
 *   A note added after a move does not block undoing the move; a second move does (old #956).
 * Undo is dispatched as a new command (receipt.undo), so it gets its own receipt and redo is
 * the undo of that receipt.
 */
export function planUndo<A extends AggregateRow>(
  kind: AggregateKind<A>,
  touched: readonly Touched[],
  current: Slice<A>,
  clock: Clock,
): Result<Slice<A>, Refusal> {
  // TODO:
  // for t of touched where t.aggregate === kind.name:
  //   row = current.get(t.id) ?? return err(not_found)
  //   created: if !kind.equal(row, fromJson(t.change.after)) -> conflicts.push("*")
  //            else next.set(id, kind.retire(row, clock))
  //   updated: conflicts += fields.filter(f => !jsonEqual(readPath(row, f.path), f.after))
  //            else next.set(id, writePaths(kind, row, fields, "back"))
  // conflicts.length ? err({ code: "changed_since", paths }) : ok(next)
  void kind;
  void touched;
  void current;
  void clock;
  throw new Error("not implemented");
}
