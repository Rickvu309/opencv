import type { ChangeId, PaperId, RunId, UserId } from "../domain/ids.ts";
import type { EventSeq } from "../domain/coach/index.ts";
import type { Tx } from "./db/index.ts";

/**
 * Cross-replica change notification. Two replicas each run HTTP and the worker, so the tab's SSE
 * stream and the writer are usually on different processes. Every writer publishes inside its
 * transaction (pg_notify on channel `u_<userId>`, delivered only on commit); every stream holds
 * one LISTEN connection per replica and fans out in memory.
 *
 * Payloads are pointers, never data: the subscriber re-reads Postgres. A lost notification costs
 * latency, not correctness, because every stream also re-reads on reconnect and on a 15 s idle tick.
 *
 * This replaces the plan's BroadcastChannel (which only reached tabs of one browser) with one
 * mechanism for tabs, devices, Coach writes and sweep writes.
 */
export type Pulse =
  | { readonly kind: "board"; readonly version: number }
  | { readonly kind: "paper"; readonly paperId: PaperId; readonly version: number; readonly changeId: ChangeId | null }
  | { readonly kind: "verdict"; readonly paperId: PaperId; readonly version: number }
  | { readonly kind: "run"; readonly runId: RunId; readonly seq: EventSeq };

export async function publish(tx: Tx, pulse: Pulse): Promise<void> {
  // TODO: SELECT pg_notify('u_' || $userId, $json) inside tx. Payload < 8000 bytes by construction.
  void tx;
  void pulse;
  throw new Error("not implemented");
}

/** Async stream of pulses for one user. Ends when `signal` aborts (Hono streamSSE onAbort). */
export function subscribe(userId: UserId, signal: AbortSignal): AsyncIterable<Pulse> {
  void userId;
  void signal;
  throw new Error("not implemented");
}
