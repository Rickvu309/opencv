import type { CommandId, PaperId, RunId } from "../kernel/ids"
import type {
  AppendOutcome, CoachOp, CoachOpResult, DocVersion, FitState, PaperHead, PaperKind, StepBatch, StepsSince,
  SuggestionSelector, SuggestionStatus, ChangeId, ClientId,
} from "./shared"

export interface SuggestionOutcome {
  /** Changes this call actually moved. Empty on a replay: revert/keep are idempotent. */
  readonly changed: readonly ChangeId[]
  readonly version: DocVersion
}

export interface PaperOutline {
  readonly head: PaperHead
  /** KEPT projection: what `expect` is compared against. `pending` marks blocks with unresolved suggestions. */
  readonly blocks: readonly { id: string; kind: string; text: string; pending: boolean }[]
}

export interface PersonPaper {
  readonly id: PaperId
  head(): Promise<PaperHead>
  readonly steps: {
    since(clientId: ClientId, version: DocVersion): Promise<StepsSince>
    append(batch: StepBatch): Promise<AppendOutcome>
  }
  readonly suggestions: {
    /** Undo one change or a whole run card. Removes insertions, restores deletions. Idempotent. */
    revert(sel: SuggestionSelector): Promise<SuggestionOutcome>
    /** Keep: drop deletion text, strip marks. Person only; the Coach handle has no such method. */
    keep(sel: SuggestionSelector): Promise<SuggestionOutcome>
    status(sel: SuggestionSelector): Promise<SuggestionStatus | "none">
  }
  readonly fit: {
    /** Latest server verdict and whether it is for the current head. Never blocks. */
    state(): Promise<FitState>
    /** Enqueue a render and resolve when a verdict for >= `version` exists, or `timeoutMs` passes. */
    verdictAt(version: DocVersion, timeoutMs: number): Promise<FitState>
  }
  /** "CV you sent" source: freeze head as a named, immutable snapshot. Idempotent on key. */
  freeze(key: CommandId, label: string): Promise<{ readonly revisionId: string }>
}

/**
 * What the Coach gets. No `keep`, no `steps.append` (raw steps), no `freeze`.
 * It can read, propose ops, and check fit. Reverting its own run is done by the person's click
 * or by CoachSurface.undoRun, not by the model.
 */
export interface CoachPaper {
  readonly id: PaperId
  read(): Promise<PaperOutline>
  /**
   * Each op independent; successes land as ONE step batch (one version bump, one push to the tab).
   * Idempotent on `key`: ChangeIds derive from (key, opIndex); replaying finds the marks already
   * in the document and returns the stored results with replayed:true.
   */
  apply(key: CommandId, ops: readonly CoachOp[]): Promise<readonly CoachOpResult[]>
  checkFit(timeoutMs: number): Promise<FitState>
}

export interface PaperCard {
  readonly head: PaperHead
  readonly favorite: boolean
}

export interface Library {
  list(query: string | null): Promise<readonly PaperCard[]>
  create(key: CommandId, kind: PaperKind, title: string | null): Promise<PaperHead>
  /** Copy of the head doc, suggestions resolved as KEPT. Idempotent on key. */
  duplicate(key: CommandId, source: PaperId, title: string | null): Promise<PaperHead | null>
  rename(key: CommandId, id: PaperId, title: string): Promise<PaperHead | null>
  /** Soft delete; purged after 30 days by the paper purge job. The Coach has no such method. */
  delete(key: CommandId, id: PaperId): Promise<boolean>
}

export type RunScope = { readonly runId: RunId }
