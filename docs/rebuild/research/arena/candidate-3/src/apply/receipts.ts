import type { Actor } from "../kernel/ctx"
import type { Brand, CommandId, Instant, JobId, RunId } from "../kernel/ids"
import type { BoardVersion } from "./model"

/**
 * Apply's own undo mechanism: field receipts. Owned here, stored in apply's table, read by no
 * other context. (Paper undoes with suggestion marks; the two never share a format.)
 */
export type ReceiptId = Brand<string, "ReceiptId">
export type Json = null | boolean | number | string | readonly Json[] | { readonly [k: string]: Json }

/** `path` is a fact name ("stage", "closure", "note") or "step:<stepId>:done". Never a column list. */
export interface FieldChange {
  readonly jobId: JobId
  readonly path: string
  readonly before: Json
  readonly after: Json
}

export interface ApplyReceipt {
  readonly id: ReceiptId
  readonly commandId: CommandId
  /** sha256 of the canonical input; same commandId + other fingerprint = 422. */
  readonly fingerprint: string
  readonly actor: Actor
  /** Denormalised from actor so "all receipts of run X" is an index lookup. */
  readonly runId: RunId | null
  /** A receipt may span jobs (batch add): changes carry the jobId, the receipt does not. */
  readonly changes: readonly FieldChange[]
  readonly boardVersion: BoardVersion
  /** Set when this receipt is itself an undo: redo = undo of the undo. */
  readonly undoes: ReceiptId | null
  readonly at: Instant
}

export type UndoPlan =
  | { readonly kind: "write"; readonly restore: readonly FieldChange[] }
  | { readonly kind: "refuse"; readonly changedSince: readonly { jobId: JobId; path: string }[] }
  | { readonly kind: "noop"; readonly reason: "already_undone" }

/**
 * Pure. `current(jobId, path)` reads the live value. All touched fields still equal `after`
 * => write `before`; otherwise refuse and name the fields. A job soft-deleted since => refuse.
 * Idempotent: the caller checks `undoes` first, so undoing twice yields noop.
 */
export function planUndo(receipt: ApplyReceipt, current: (jobId: JobId, path: string) => Json | undefined): UndoPlan {
  throw new Error("not implemented")
  // TODO: if any receipt already has undoes === receipt.id -> noop
  //       for each change: current(...) deepEquals change.after ? ok : collect changedSince
  //       any changedSince -> refuse, else restore = changes.map(swap before/after)
}

/**
 * Run undo = undoes the run's receipts newest first, each through planUndo.
 * Not all-or-nothing: a refused receipt is reported and the rest still undo, because a
 * half-restored board that stops at the first conflict is worse than a partial report.
 */
export function orderForRunUndo(receipts: readonly ApplyReceipt[]): readonly ApplyReceipt[] {
  throw new Error("not implemented") // TODO: sort by boardVersion desc, drop receipts that are themselves undos
}
