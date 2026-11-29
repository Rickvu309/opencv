/**
 * Run events: the only thing the browser tails. Every event has a gapless per-run `seq`, which IS the SSE Last-Event-ID
 * (the plan's RunEvent has no id field, so resume had nothing to resume from: D-18).
 */
import type { PaperId, RunId } from "../core/ids";
import type { Instant } from "../core/time";

export interface QuestionOption { readonly id: string; readonly label: string; readonly detail?: string }

export type RunEventBody =
  | { readonly t: "step"; readonly stepId: string; readonly label: string; readonly detail?: string; readonly status: "pending" | "active" | "done" }
  | { readonly t: "text"; readonly delta: string }
  /** One card per run per Paper. `changes` counts live paper receipts of this run; `fits` is a FitVerdict for >= the run's last version, or null. */
  | { readonly t: "artifact"; readonly paperId: PaperId; readonly changes: number; readonly fits: boolean | null }
  | { readonly t: "question"; readonly questionId: string; readonly prompt: string; readonly options: readonly QuestionOption[]; readonly allowOther: boolean }
  /** Proposal body lives in `proposals` (typed Proposal); the event is a pointer so unknown JSON never rides the stream. */
  | { readonly t: "proposal"; readonly proposalId: string; readonly summary: string }
  | { readonly t: "usage"; readonly usedPercent: number }
  | { readonly t: "done"; readonly workedMs: number; readonly receiptCount: number }
  | { readonly t: "stopped" }
  | { readonly t: "error"; readonly code: "model" | "tool" | "internal"; readonly message: string }
  | { readonly t: "capped"; readonly resetsAt: Instant };

export type RunEvent = RunEventBody & { readonly runId: RunId; readonly seq: number; readonly at: Instant };

/** Persisted text deltas are coalesced (<= 1 row per 250 ms) so a 2-minute run is ~500 rows, not 20k. */
export const TEXT_COALESCE_MS = 250;
export const isTerminal = (e: RunEventBody): boolean => e.t === "done" || e.t === "stopped" || e.t === "error" || e.t === "capped";
