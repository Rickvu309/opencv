/**
 * Browser-safe entry for Coach: the run event vocabulary, the run state machine, and the quota
 * arithmetic, so the tab renders "38% used" with the same function the server admits runs with.
 */
import type { Brand, Instant, Micros, PaperId, RunId } from "../kernel/ids"
import type { ContextName } from "../kernel/surface"
import { weekStart, type Zone } from "../kernel/time"

export type EventSeq = Brand<number, "EventSeq">
export type Percent = Brand<number, "Percent">

// ---------------------------------------------------------------- events

export interface ChangeSummary {
  readonly context: ContextName
  readonly pending: number
  readonly settled: number
  readonly paperId?: PaperId
  readonly fits?: boolean | null
}

/**
 * The stream the tab tails. `seq` is the SSE id: dense, per run, assigned by the worker when it
 * persists the event, so `Last-Event-ID` replay is `WHERE seq > $1 ORDER BY seq`.
 * Persisted events are coalesced: text deltas are buffered ~250 ms per row, not one row per token.
 */
export type RunEvent =
  | { readonly t: "step"; readonly id: string; readonly label: string; readonly detail?: string; readonly status: "active" | "done" | "pending" }
  | { readonly t: "text"; readonly delta: string }
  | { readonly t: "artifact"; readonly changes: readonly ChangeSummary[] }
  | { readonly t: "question"; readonly questionId: string; readonly prompt: string; readonly options: readonly { id: string; label: string }[]; readonly allowOther: boolean }
  | { readonly t: "proposal"; readonly proposalId: string; readonly tool: string; readonly summary: string }
  | { readonly t: "resolved"; readonly proposalId: string; readonly outcome: "approved" | "denied" | "stale" }
  | { readonly t: "usage"; readonly costMicros: Micros }
  | { readonly t: "done"; readonly workedMs: number }
  | { readonly t: "error"; readonly message: string }
  | { readonly t: "capped"; readonly resetsAt: Instant }

export interface RunEnvelope {
  readonly runId: RunId
  readonly seq: EventSeq
  readonly at: Instant
  readonly event: RunEvent
}

// ---------------------------------------------------------------- lifecycle

export type RunState =
  | { readonly s: "queued" }
  | { readonly s: "running"; readonly startedAt: Instant }
  /** Worker is NOT held: the pg-boss job ended; an answer or decision enqueues the continuation. */
  | { readonly s: "waiting"; readonly on: "question" | "proposal"; readonly id: string }
  | { readonly s: "stopping" }
  | { readonly s: "done" | "failed" | "cancelled" | "capped" }

export type RunSignal =
  | { readonly t: "claim"; readonly at: Instant }
  | { readonly t: "ask"; readonly on: "question" | "proposal"; readonly id: string }
  | { readonly t: "answer"; readonly id: string }
  | { readonly t: "stop" }
  | { readonly t: "finish" }
  | { readonly t: "fail" }
  | { readonly t: "budget_exhausted_before_start" }
  | { readonly t: "ceiling_hit" }

/**
 * Pure. Terminal states absorb every signal (replaying "finish" after a restart is a no-op, not an error).
 * Invariant: at most one run per user is non-terminal; a new send while "waiting" cancels the waiting run.
 */
export function transition(state: RunState, signal: RunSignal): RunState {
  throw new Error("not implemented")
}

/** Hard ceilings so a looping model cannot spend unbounded money inside one admitted run. */
export const RUN_CEILING = { modelCalls: 40, toolCalls: 80, costMicros: 500_000 as Micros } as const

// ---------------------------------------------------------------- quota

export interface LedgerRow {
  readonly at: Instant
  readonly costMicros: Micros
}

export interface QuotaStatus {
  readonly usedMicros: Micros
  readonly budgetMicros: Micros
  readonly percent: Percent
  readonly resetsAt: Instant
  readonly state: "ok" | "capped"
}

/**
 * Pure. Sums rows inside the current [weekStart, +7d) in `zone`. Rows store instants only, so a
 * zone change moves the window by hours and never needs a data migration.
 * percent is floor(used / budget * 100), clamped to 100.
 */
export function quotaOf(rows: readonly LedgerRow[], budget: Micros, now: Instant, zone: Zone): QuotaStatus {
  throw new Error("not implemented")
  void weekStart
}
