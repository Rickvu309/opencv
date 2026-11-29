import type { Refusal } from "../kernel/ctx"
import type { CommandId, JobId } from "../kernel/ids"
import type { CoachKeys, InputOf, SameKeys } from "../kernel/surface"
import type { ApplyContracts, ApplyKey } from "./contracts"
import type { BoardSnapshot, BoardVersion, JobCard } from "./model"
import type { ReceiptId } from "./receipts"

export type { Refusal }
/**
 * Every writer returns this. `replayed` is true when the commandId had already committed:
 * the caller gets the same value and receiptId, nothing is written, the version does not move.
 */
export type Receipted<T, R extends string> =
  | { readonly ok: true; readonly value: T; readonly receiptId: ReceiptId; readonly boardVersion: BoardVersion; readonly replayed: boolean }
  | { readonly ok: false; readonly refusal: Refusal<R | "idempotency_conflict">; readonly boardVersion: BoardVersion }

type In<K extends ApplyKey> = InputOf<ApplyContracts[K]>
type Common = "not_found" | "stale"

export interface JobDetail {
  readonly card: JobCard
  readonly steps: readonly { id: string; label: string; done: boolean }[]
  readonly note: string
}

export type CaptureOutcome =
  | { readonly kind: "duplicate"; readonly existing: JobCard }
  | { readonly kind: "draft"; readonly role: string | null; readonly company: string | null; readonly deadline: string | null; readonly evidence: Readonly<Record<string, string>> }
  | { readonly kind: "paste_needed"; readonly why: "blocked" | "empty" | "unreadable" }

export interface BoardReads {
  /**
   * Page load. Reads, then sweeps quiet jobs in the same transaction (System actor), then returns
   * the post-sweep snapshot with the notices the person has not seen. The ONLY method that writes on read.
   */
  open(): Promise<BoardSnapshot>
  /** Pure read. Focus refetch and the Coach's read_board use this; it never sweeps. */
  peek(): Promise<BoardSnapshot>
  job(number: number): Promise<JobDetail | null>
  /** Canonical key -> duplicate check -> guarded fetch -> JSON-LD -> model extraction. Spend goes to the ledger. */
  capture(input: { url: string } | { text: string }): Promise<CaptureOutcome>
}

/** One method per contract key. SameKeys below makes a missing or extra method a compile error. */
export interface ApplyWriters {
  move(key: CommandId, i: In<"move">): Promise<Receipted<JobCard, Common | "closed_needs_nothing">>
  add(key: CommandId, i: In<"add">): Promise<Receipted<readonly JobCard[], "duplicate" | "missing_role">>
  edit(key: CommandId, i: In<"edit">): Promise<Receipted<JobCard, Common>>
  setInterview(key: CommandId, i: In<"setInterview">): Promise<Receipted<JobCard, Common>>
  setOffer(key: CommandId, i: In<"setOffer">): Promise<Receipted<JobCard, Common>>
  linkCv(key: CommandId, i: In<"linkCv">): Promise<Receipted<JobCard, Common | "no_such_paper">>
  addStep(key: CommandId, i: In<"addStep">): Promise<Receipted<JobCard, Common>>
  toggleStep(key: CommandId, i: In<"toggleStep">): Promise<Receipted<JobCard, Common>>
  removeStep(key: CommandId, i: In<"removeStep">): Promise<Receipted<JobCard, Common>>
  /**
   * Saga: duplicate the Paper (keyed `${key}:dup`) then link it (keyed `${key}:link`).
   * Each step is idempotent, so a crash between them is repaired by replaying the call.
   * Not one transaction when Paper is not co-located; see rationale "where it strains".
   */
  tailorCopy(key: CommandId, i: In<"tailorCopy">): Promise<Receipted<JobCard, Common | "no_such_paper">>
  delete(key: CommandId, i: In<"delete">): Promise<Receipted<{ readonly jobId: JobId }, "not_found">>
}
export const _writersMatchContracts: SameKeys<ApplyWriters, ApplyContracts> = true

export type UndoOutcome =
  | { readonly ok: true; readonly receiptId: ReceiptId; readonly boardVersion: BoardVersion }
  | { readonly ok: false; readonly code: "changed_since" | "not_found" | "not_yours"; readonly fields: readonly string[] }

export interface UndoApi {
  /** Writes `before` as a new receipt iff every touched field still equals `after`. Replays are no-ops. */
  undo(receiptId: ReceiptId): Promise<UndoOutcome>
}

/** What a person gets. Includes delete, and `undoLast` for the Z shortcut. */
export interface PersonBoard extends BoardReads, ApplyWriters, UndoApi {
  undoLast(): Promise<UndoOutcome>
}

/** Mapped from the contracts: any key whose policy is "never" is absent. Cannot be widened by a cast-free caller. */
export type CoachBoard = BoardReads & Pick<ApplyWriters, CoachKeys<ApplyContracts>> & UndoApi
