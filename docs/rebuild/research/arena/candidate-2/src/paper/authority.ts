/**
 * The collab boundary. ONE authority per Paper, ONE row lock, TWO producers of steps:
 *   - the person's browser, through the `paper.steps` stream command (steps rebased by prosemirror-collab client side)
 *   - the server, through DocWrites emitted by record commands (Coach suggestions, Keep, revert)
 * Both serialise on `papers.id FOR UPDATE`. A server-produced step is built against the head under that lock,
 * so it never needs rebasing; it is simply appended with clientId "server" and a new version, then fanned out.
 *
 * Invariants
 *  A1  version == count of accepted steps. Never decreases. Snapshots and pruning never change it.
 *  A2  A client batch is accepted iff batch.baseVersion == head.version, else `behind` with the missing steps.
 *  A3  Re-sending the same (clientId, baseVersion, steps.length) is a no-op returning the same version (natural-key idempotency; no receipts row).
 *  A4  A DocWrite and the receipt that records it commit in ONE transaction, so "suggestion exists" == "receipt exists".
 *  A5  Server steps carry addToHistory:false semantics: the editor must not put them on the person's Ctrl+Z stack.
 */
import type { ChangeId, PaperId, RunId } from "../core/ids";
import type { DocWrite } from "../core/command";
import type { Instant } from "../core/time";
import type { DocJson, PaperHead, StepJson, BlockIndex } from "./schema";

export interface ClientBatch {
  readonly paperId: PaperId;
  readonly clientId: string;
  readonly baseVersion: number;
  readonly steps: readonly StepJson[];
}
export type AppendResult =
  | { readonly ok: true; readonly version: number }
  | { readonly ok: false; readonly reason: "behind"; readonly version: number; readonly missing: readonly StepJson[]; readonly missingClientIds: readonly string[] }
  | { readonly ok: false; readonly reason: "schema"; readonly message: string };

export interface StepBatch { readonly paperId: PaperId; readonly fromVersion: number; readonly steps: readonly StepJson[]; readonly clientIds: readonly string[] }

/** Port; implemented in server/paper with Drizzle + a headless EditorState. */
export interface PaperAuthority {
  head(paperId: PaperId): Promise<PaperHead>;
  index(paperId: PaperId): Promise<BlockIndex>;
  /** Stream-command body. */
  append(batch: ClientBatch): Promise<AppendResult>;
  /** Record-command write phase. Runs inside the caller's transaction, holding the paper lock. */
  commit(write: DocWrite): Promise<{ readonly fromVersion: number; readonly toVersion: number }>;
  /** Pending suggestion state for undo guards. */
  suggestion(paperId: PaperId, changeId: ChangeId): Promise<"pending" | "kept" | "reverted" | "gone">;
  /** Durable copy of the KEPT projection at the current head; idempotent per version; exempt from pruning. Used by "CV you sent". */
  ensureSnapshot(paperId: PaperId): Promise<{ readonly snapshotId: string; readonly version: number }>;
  stepsSince(paperId: PaperId, version: number): Promise<StepBatch>;
  /** Cross-replica fan-out of accepted steps to open tabs. TODO: Postgres LISTEN/NOTIFY needs a session connection, not the Neon pooler. */
  subscribe(paperId: PaperId, since: number, signal: AbortSignal): AsyncIterable<StepBatch>;
}

/** What the headless editor does for each DocWrite. The tricky, library-bound part. */
export function stepsForSuggestion(_doc: DocJson, _payload: { readonly runId: RunId }, _changeId: ChangeId, _at: Instant): readonly StepJson[] {
  // TODO(suggest): run withSuggestChanges over a headless EditorState; word-diff expect->replace; tag every mark/node attr with {changeId, runId};
  // TODO(revert): collect all marks and node attrs with changeId (position-free), invert in reverse document order.
  // TODO(keep): drop deletion text, strip insertion marks, clear node attrs for changeId.
  // TODO(structural): move_block = ghost at source + insert at target, both carrying changeId; revert removes both.
  throw new Error("not implemented");
}
