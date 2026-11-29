import type { Instant, JobId, LocalDate, PaperId } from "../kernel/ids"
import type { Brand } from "../kernel/ids"
import type { ClosedReason, StageId } from "./stages"

export type BoardVersion = Brand<number, "BoardVersion">

/** CV chip derived at read time from the Paper context. "deleted" is never stored on the job. */
export type CvChip =
  | { readonly kind: "none" }
  | { readonly kind: "linked"; readonly paperId: PaperId; readonly title: string }
  | { readonly kind: "deleted" }

/** The projection the board renders and the optimistic reducer rewrites. Detail is fetched per job. */
export interface JobCard {
  readonly id: JobId
  readonly number: number
  /** Bumped on every write to this job. Proposal guards and stale-undo checks compare it. */
  readonly version: number
  readonly stage: StageId
  readonly role: string
  readonly company: string
  readonly deadline: LocalDate | null
  readonly lastActivityAt: Instant
  readonly cv: CvChip
  /** One "dated thing" per stage, in the shape `needsYouNext` sorts on. */
  readonly nextDated: LocalDate | Instant | null
  readonly notNow: { readonly since: LocalDate; readonly why: "person" | "quiet" } | null
  readonly closure: { readonly closedOn: LocalDate; readonly reason: ClosedReason | null } | null
  readonly application: { readonly appliedOn: LocalDate; readonly sentTitle: string | null } | null
}

export interface SweepNotice {
  readonly jobId: JobId
  readonly title: string
  readonly quietDays: number
  readonly receiptId: string
}

export interface BoardSnapshot {
  readonly boardVersion: BoardVersion
  readonly jobs: readonly JobCard[]
  /** Only `open()` fills it: sweep receipts the person has not acknowledged. */
  readonly unseenSweeps: readonly SweepNotice[]
}

export type Stamp =
  | { readonly kind: "closes_in"; readonly days: number }
  | { readonly kind: "deadline_passed" }
  | { readonly kind: "quiet_for"; readonly days: number; readonly movesInDays: number | null }
  | { readonly kind: "interview"; readonly days: number }
  | { readonly kind: "reply_in"; readonly days: number }
  | { readonly kind: "closed" }
  | { readonly kind: "offer" }
  | { readonly kind: "none" }
