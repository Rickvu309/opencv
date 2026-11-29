import type { ChatId, RunId, UserId } from "../../domain/ids.ts";
import type { EventSeq, ModelId, RunEvent, SendOutcome } from "../../domain/coach/index.ts";
import type { ToolDefinition } from "./tools.ts";

/**
 * The model behind a run. Two implementations with the same events and the same tools:
 * `anthropic` (streaming Messages API, tool_choice auto, strict tools, adaptive thinking, cached
 * system prompt + tool list) and `fake` (scripted scenarios from tests/fixtures/coach). Boot
 * refuses `fake` when NODE_ENV=production.
 */
export interface ModelRuntime {
  readonly kind: "anthropic" | "fake";
  call(request: { readonly model: ModelId; readonly system: string; readonly tools: readonly ToolDefinition[]; readonly messages: readonly unknown[]; readonly signal: AbortSignal }): AsyncIterable<ModelStreamEvent>;
}
export type ModelStreamEvent =
  | { readonly kind: "text"; readonly delta: string }
  | { readonly kind: "tool_use"; readonly id: string; readonly name: string; readonly input: unknown }
  | { readonly kind: "stop"; readonly reason: "end_turn" | "tool_use" | "max_tokens" | "refusal"; readonly usage: { readonly input: number; readonly output: number; readonly cacheRead: number; readonly cacheWrite: number } };

/**
 * POST /api/coach/chats/:id/messages.
 *   1. store the message (NFC)
 *   2. budget(quotaWeek) -> capped: return { kind: "capped" } and create NO run
 *   3. a run is queued/running on this chat -> attach the message to the next run: { kind: "queued" }
 *   4. insert coach_runs (queued), enqueue pg-boss `coach.run` as a safety net, then try to start it
 *      in this process right away (claimLease). pg-boss polling alone would eat the 1.5 s
 *      first-event budget; it only recovers runs whose lease expired.
 */
export async function sendMessage(userId: UserId, chatId: ChatId, text: string, attachmentIds: readonly string[]): Promise<SendOutcome> {
  void userId;
  void chatId;
  void text;
  void attachmentIds;
  throw new Error("not implemented");
}

/**
 * The loop. Holds a lease (coach_runs.lease_owner, lease_until; heartbeat every 10 s). pg-boss
 * is at-least-once, not exactly-once, so a second worker that gets the job fails claimLease and exits.
 *
 *   turn = last completed turn + 1; if events exist for `turn` -> append turn_reset (resume)
 *   loop:
 *     if stop flag -> end stopped
 *     if !mayContinue(...) -> end capped
 *     stream model call; append coalesced text events with `turn`
 *     recordModelCall (callKey runId:turn, attempt)  + usage event, same tx
 *     for each tool_use (in order): executeTool -> tool_result; its events in the tool's tx
 *     a question tool -> end awaiting_answer
 *     stop reason end_turn -> follow_ups, artifact cards, end done
 *     turn += 1
 * Every append bumps seq and publishes a run pulse.
 */
export async function workRun(runId: RunId, workerId: string): Promise<void> {
  void runId;
  void workerId;
  throw new Error("not implemented");
}

/** Stop (W4.11 square): sets the flag; the loop checks it between model calls and tool calls, and aborts the stream. */
export async function stopRun(userId: UserId, runId: RunId): Promise<void> {
  void userId;
  void runId;
  throw new Error("not implemented");
}

/**
 * GET /api/coach/runs/:id/events (SSE, id = seq). Replays seq > afterSeq from Postgres, then
 * waits on run pulses and reads new rows. Ends after the `end` event. A closed tab does NOT stop
 * the run; it only closes this stream.
 */
export function tailRun(userId: UserId, runId: RunId, afterSeq: EventSeq | 0, signal: AbortSignal): AsyncIterable<RunEvent> {
  void userId;
  void runId;
  void afterSeq;
  void signal;
  throw new Error("not implemented");
}
