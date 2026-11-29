import type { ActorOf, Ctx, Refusal } from "../kernel/ctx"
import type { ChatId, CommandId, RunId } from "../kernel/ids"
import type { CoachSurface, UndoReport } from "../kernel/surface"
import type { Ledger } from "./ledger"
import type { ModelRuntime, RunStore } from "./run"
import type { EventSeq, QuotaStatus, RunEnvelope } from "./shared"

export type { RunEnvelope, RunEvent, QuotaStatus, RunState } from "./shared"

/**
 * PUBLIC ENTRY of Coach (server). Owns: chats, messages, runs, run events, the usage ledger,
 * attachments, its idempotency table. Imports NO other context: it is handed CoachSurfaces.
 */
export interface CoachSession {
  /** Stores the message, checks quota, creates the run, enqueues it. Idempotent on key. */
  send(key: CommandId, msg: { readonly chatId: ChatId; readonly text: string }): Promise<
    | { readonly ok: true; readonly runId: RunId; readonly replayed: boolean }
    | { readonly ok: false; readonly refusal: Refusal<"capped" | "busy" | "idempotency_conflict"> }
  >
  /** Replays rows with seq > after, then tails. Ends after a terminal event. */
  events(runId: RunId, after: number | EventSeq | null): AsyncIterable<RunEnvelope>
  stop(runId: RunId): Promise<void>
  answer(runId: RunId, questionId: string, answer: { readonly optionId: string } | { readonly other: string }): Promise<void>
  /** Approve executes the stored input with the stored guard; a stale guard yields `resolved: stale`. */
  decide(runId: RunId, proposalId: string, outcome: "approve" | "deny"): Promise<void>
  /**
   * ONE "Undo changes" for a run that touched several contexts. Fans out to each surface's own
   * mechanism (receipts for Apply, suggestion marks for Paper). Not atomic: every context reports
   * what it undid and what it skipped, and the UI says "Undid 3 of 4".
   */
  undoRun(runId: RunId): Promise<readonly UndoReport[]>
  quota(): Promise<QuotaStatus>
}

export interface CoachModule {
  open(ctx: Ctx<ActorOf<"person">>): CoachSession
  /** Worker side: the pg-boss handler registers this. */
  readonly worker: { handle(runId: RunId): Promise<void> }
}

export function createCoach(deps: { store: RunStore; model: ModelRuntime; surfaces: readonly CoachSurface[]; ledger: Ledger }): CoachModule {
  throw new Error("not implemented")
}
