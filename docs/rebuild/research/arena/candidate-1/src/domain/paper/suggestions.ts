import type { Node } from "prosemirror-model";
import type { Step } from "prosemirror-transform";
import type { ChangeId, RunId } from "../ids.ts";
import type { Result } from "../result.ts";

/**
 * Two projections of a doc that has pending suggestions.
 *   kept:     insertions in, deletions out, inserted/moved blocks in place, deleted blocks gone.
 *   original: every pending change reverted.
 * The page fit, the server verdict, the PDF, the DOCX and the "CV you sent" snapshot all use
 * `kept`. So the client fit hint measures a kept-projection clone, not the live editable,
 * whose struck words would make it read taller than the PDF.
 */
export type Projection = "kept" | "original";
export function project(doc: Node, projection: Projection): Node {
  void doc;
  void projection;
  throw new Error("not implemented");
}

export type ResolveTarget = { readonly changeId: ChangeId } | { readonly runId: RunId };
export type Decision = "keep" | "revert";

/**
 * Steps that resolve suggestions. "Undo" on a change row = revert {changeId}; "Undo changes" on a
 * run card = revert {runId}; Keep = keep. Always executed on the server through the step log
 * (server/paper), whether or not the Paper is open, so the artifact card on /coach works the same
 * as the editor's Undo, and there is one way to resolve a suggestion.
 * Idempotent: resolving an already-resolved target returns ok with no steps.
 */
export function planResolve(doc: Node, target: ResolveTarget, decision: Decision): Result<readonly Step[], { readonly code: "no_such_change" }> {
  void doc;
  void target;
  void decision;
  throw new Error("not implemented");
}

export type PendingChange = { readonly changeId: ChangeId; readonly runId: RunId; readonly summary: string };
/** Drives the run card's "3 changes" and Download's unresolved-suggestions warning. */
export function pendingChanges(doc: Node): readonly PendingChange[] {
  void doc;
  throw new Error("not implemented");
}
