import type { Node } from "prosemirror-model";
import type { Step } from "prosemirror-transform";
import type { PaperId, RunId, ToolUseId, UserId } from "../../domain/ids.ts";
import type { OpPlan } from "../../domain/paper/index.ts";
import type { Tx } from "../db/index.ts";

/**
 * The Paper document's ledger: papers.doc + papers.version + paper_steps(paper_id, version,
 * client_id, step). The second write door, for document bodies only. Two writers use it:
 * the person's tabs (collab clients) and the server (Coach ops and suggestion resolution).
 *
 * Invariants:
 * - The server APPLIES every step to papers.doc in the append transaction (Step.fromJSON +
 *   step.apply against the paper schema). A step that fails to apply is refused; so papers.doc is
 *   always the head and read_paper never replays a log.
 * - Client steps may not add or remove insertion/deletion marks or `suggest` attrs. Only the
 *   server writes suggestions. Paste strips them in the editor (transformPasted).
 * - Batch cap: 200 steps or 256 KB per append.
 * - Pruning keeps every step newer than 30 days even after a snapshot, so a tab that was offline
 *   with steps in IndexedDB can still rebase. Older than that is a `gap` (below), never silent loss.
 */
export type AppendResult =
  | { readonly kind: "accepted"; readonly version: number }
  | { readonly kind: "behind"; readonly since: number; readonly steps: readonly Step[]; readonly clientIds: readonly string[] }
  | { readonly kind: "gap"; readonly doc: Node; readonly version: number } // client saves its local doc as a "Recovered on this device" snapshot, then reloads
  | { readonly kind: "refused"; readonly reason: "step_failed" | "suggestion_mark" | "too_large" | "not_found" };

export async function appendClientSteps(
  userId: UserId,
  paperId: PaperId,
  batch: { readonly baseVersion: number; readonly clientId: string; readonly steps: readonly unknown[] },
): Promise<AppendResult> {
  // TODO: withUserTx(userId, { paper: paperId }, tx => { lock papers row; if baseVersion !== version
  //   -> behind or gap; parse + apply; insert steps; maybe snapshot (every 50 steps or 5 min since last);
  //   publish(tx, { kind: "paper", ... }) })
  void userId;
  void paperId;
  void batch;
  throw new Error("not implemented");
}

/**
 * Server-authored steps at the head. Idempotent per op: (paper_id, run_id, tool_use_id) is unique
 * in paper_ops, so a Coach tool call retried after a worker crash returns the first result
 * instead of writing the suggestion twice. clientId is `coach:<runId>` so the editor can label it.
 */
export type ServerAuthor = { readonly kind: "coach"; readonly runId: RunId; readonly toolUseId: ToolUseId } | { readonly kind: "resolve"; readonly key: string };
export async function appendServerSteps(
  tx: Tx,
  paperId: PaperId,
  author: ServerAuthor,
  plan: (head: Node, version: number) => OpPlan | readonly Step[],
): Promise<{ readonly version: number; readonly replayed: boolean }> {
  // `plan` runs against the locked head, so it can never be computed against a stale doc.
  void tx;
  void paperId;
  void author;
  void plan;
  throw new Error("not implemented");
}

export async function stepsSince(tx: Tx, paperId: PaperId, version: number): Promise<AppendResult> {
  void tx;
  void paperId;
  void version;
  throw new Error("not implemented");
}
