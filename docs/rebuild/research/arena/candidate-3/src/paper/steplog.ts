import type { Tx } from "../kernel/ctx"
import type { PaperId } from "../kernel/ids"
import type { AppendOutcome, ClientId, DocVersion, StepBatch, StepJson, StepsSince } from "./shared"

/**
 * THE collab boundary. Paper owns the log, the authority doc and the version. Nothing else
 * (not the Coach, not HTTP) appends steps; the Coach reaches the log only through CoachPaper.apply.
 *
 * Invariants
 *  1. One writer path. `(paper_id, version)` is the primary key, so two concurrent appends to the
 *     same base cannot both win; the loser gets "behind" and rebases.
 *  2. A batch is atomic. All steps apply to the authority doc under the schema, or none do.
 *  3. Replay is a no-op. `(paper_id, client_id, seq)` is unique; a retried POST returns the first answer.
 *  4. The server never rewrites a step. Normalisation is verified, not applied: a batch whose text
 *     is not NFC is refused ("not_nfc") because changing text inside a step changes lengths and
 *     desyncs every other client's unconfirmed steps. The tab normalises before sending.
 *  5. Pruning keeps a snapshot at version S; a client with baseVersion < S gets "reset".
 */
export interface StepLog {
  append(tx: Tx, paper: PaperId, origin: StepOrigin, batch: StepBatch): Promise<AppendOutcome>
  since(tx: Tx, paper: PaperId, version: DocVersion): Promise<StepsSince>
  /** Every 50 steps or 5 minutes, whichever is first. Idempotent on (paper, version). */
  snapshotIfDue(tx: Tx, paper: PaperId): Promise<{ readonly snapshotted: boolean; readonly prunedBefore: DocVersion }>
}

/** Who produced the batch. Coach batches carry the run so the change ledger can be written in the same tx. */
export type StepOrigin =
  | { readonly kind: "person"; readonly clientId: ClientId }
  | { readonly kind: "coach"; readonly clientId: ClientId; readonly runId: string }

/** Server-side Coach edits arrive as already-built steps; same validation, same log. */
export type BuiltCoachBatch = { readonly steps: readonly StepJson[]; readonly changeIds: readonly string[] }
