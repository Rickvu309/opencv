import type { ChangeId, ChatId, PaperId, ProposalId, QuestionId, ReceiptId, RunId } from "../ids.ts";
import type { FitStatus } from "../paper/index.ts";
import type { Instant } from "../time.ts";

/**
 * Run lifecycle. One row in coach_runs; the status column is derived from the last status event
 * (the events are the source of truth; the column is a cache the worker writes in the same tx).
 *
 *   queued --lease--> running --model done--> done
 *                       |  \--question------> awaiting_answer   (terminal for this run; the answer is a new message)
 *                       |   \--stop flag----> stopped
 *                       |    \--budget------> capped
 *                       \--lease expired----> queued (attempt + 1, max 3) --> failed
 *
 * At most one run per chat is queued or running: unique partial index on coach_runs(chat_id)
 * WHERE status IN ('queued','running'). A message sent while a run works is stored and starts
 * the next run when this one ends (W2.5 "You can keep typing").
 */
export type RunStatus = "queued" | "running" | "awaiting_answer" | "done" | "stopped" | "capped" | "failed";
export const TERMINAL: ReadonlySet<RunStatus> = new Set(["awaiting_answer", "done", "stopped", "capped", "failed"]);

/** Per-run, gapless, starts at 1. It is the SSE `id`, so Last-Event-ID resumes exactly. */
export type EventSeq = number & { readonly __eventSeq: true };

/**
 * `turn` is the index of the model call that produced the event. When a worker dies mid-stream,
 * the resumed attempt re-issues that call and first writes `turn_reset`: clients drop text and
 * steps of that turn and render the new ones. That is how "resume after restart" has no duplicates.
 */
export type RunEvent = { readonly seq: EventSeq; readonly turn: number; readonly at: Instant } & RunEventBody;

export type QuestionOption = { readonly id: string; readonly label: string; readonly detail: string | null };

export type RunEventBody =
  | { readonly t: "status"; readonly status: RunStatus }
  | { readonly t: "turn_reset"; readonly turn: number }
  | { readonly t: "step"; readonly stepId: string; readonly label: string; readonly detail: string | null; readonly state: "pending" | "active" | "done" } // W2.5
  | { readonly t: "text"; readonly delta: string } // coalesced to >= 100 ms per row
  | { readonly t: "tool"; readonly toolUseId: string; readonly tool: string; readonly state: "started" | "done" | "refused" | "proposed" }
  | { readonly t: "receipt"; readonly receiptId: ReceiptId; readonly boardVersion: number | null }
  | { readonly t: "paper_change"; readonly paperId: PaperId; readonly changeId: ChangeId; readonly version: number }
  | { readonly t: "artifact"; readonly paperId: PaperId; readonly changes: number; readonly fit: FitStatus | "pending" } // W2.8
  | { readonly t: "question"; readonly questionId: QuestionId; readonly prompt: string; readonly options: readonly QuestionOption[]; readonly allowOther: boolean } // W2.9
  | { readonly t: "proposal"; readonly proposalId: ProposalId; readonly summary: string } // confirm policy; input stays server-side
  | { readonly t: "usage"; readonly costMicros: number }
  | { readonly t: "follow_ups"; readonly items: readonly string[] }
  | { readonly t: "end"; readonly status: Exclude<RunStatus, "queued" | "running">; readonly workedMs: number; readonly resetsAt: Instant | null; readonly message: string | null };

/** What POST /api/coach/chats/:id/messages returns. A capped send creates no run at all. */
export type SendOutcome =
  | { readonly kind: "started"; readonly runId: RunId }
  | { readonly kind: "queued"; readonly behind: RunId }
  | { readonly kind: "capped"; readonly resetsAt: Instant };

/** A chat's scope decides the prompt context. Tailoring from Apply has both a job and a Paper. */
export type ChatScope =
  | { readonly kind: "global" }
  | { readonly kind: "paper"; readonly paperId: PaperId }
  | { readonly kind: "job"; readonly jobId: string; readonly paperId: PaperId | null };

export type ChatRef = { readonly id: ChatId; readonly scope: ChatScope };

/**
 * The client's view of a run, folded from events in seq order. `turn_reset` drops the text and
 * steps of that turn. Pure, so the SSE replay after a reload renders exactly what a live tail did.
 */
export type RunView = {
  readonly lastSeq: EventSeq | 0;
  readonly status: RunStatus;
  /** Text per model call, so turn_reset can drop exactly one turn. */
  readonly turns: readonly { readonly turn: number; readonly text: string }[];
  readonly steps: readonly { readonly turn: number; readonly stepId: string; readonly label: string; readonly detail: string | null; readonly state: "pending" | "active" | "done" }[];
  readonly cards: readonly RunEventBody[];
  readonly workedMs: number | null;
};
export function foldRun(view: RunView, event: RunEvent): RunView {
  if (event.seq <= view.lastSeq) return view; // duplicate delivery after reconnect
  void event;
  throw new Error("not implemented");
}
