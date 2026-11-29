/**
 * Run lifecycle. A run is a durable state machine in Postgres; a worker only ever advances it.
 * The plan describes one worker loop per run (02 L296) but also needs the loop to wait for the person (question, proposal):
 * a pg-boss job cannot block for hours. So `awaiting` RELEASES the worker; an answer enqueues a resume job. D-17.
 */
import type { ChatId, RunId, UserId } from "../core/ids";
import type { ToolOutcome, ToolSpec } from "../core/tools";
import type { Json } from "../core/ids";
import type { Clock } from "../core/time";
import type { RunEventBody } from "./events";
import type { ModelId } from "./plans";
import type { Usage } from "./quota";

export type RunState =
  | { readonly s: "queued" }
  | { readonly s: "running" }
  | { readonly s: "awaiting"; readonly on: { readonly kind: "question" | "proposal"; readonly id: string } }
  | { readonly s: "stopping" }
  | { readonly s: "finished"; readonly how: "done" | "stopped" | "error" | "capped" };

export type RunCause =
  | "admitted" | "needs_person" | "answered" | "stop_requested" | "finished_ok" | "finished_error" | "capped" | "ceiling_hit";

/** Total transition function. Anything not listed is a bug and returns null. Idempotent for finished. */
export function transition(s: RunState, c: RunCause, on?: { kind: "question" | "proposal"; id: string }): RunState | null {
  if (s.s === "finished") return s; // late stop/answer after the end is a no-op, not an error
  switch (c) {
    case "admitted": return s.s === "queued" ? { s: "running" } : null;
    case "needs_person": return s.s === "running" && on ? { s: "awaiting", on } : null;
    case "answered": return s.s === "awaiting" ? { s: "running" } : null;
    case "stop_requested": return s.s === "queued" ? { s: "finished", how: "stopped" } : { s: "stopping" };
    case "finished_ok": return s.s === "running" || s.s === "stopping" ? { s: "finished", how: s.s === "stopping" ? "stopped" : "done" } : null;
    case "finished_error": return { s: "finished", how: "error" };
    case "capped": return s.s === "queued" ? { s: "finished", how: "capped" } : null;
    case "ceiling_hit": return s.s === "running" ? { s: "finished", how: "capped" } : null;
  }
}

export interface RunRow {
  readonly id: RunId; readonly chatId: ChatId; readonly userId: UserId;
  readonly state: RunState;
  /** The message that started it. Messages typed while running queue as the NEXT run on the same chat, strictly FIFO per chat. */
  readonly messageIndex: number;
}

export interface ToolUse { readonly id: string; readonly name: string; readonly input: Json }
export interface ModelTurn {
  readonly model: ModelId; readonly usage: Usage; readonly text: string;
  readonly toolUses: readonly ToolUse[]; readonly stop: "end_turn" | "tool_use" | "max_tokens";
}
export interface ModelPort {
  /** Anthropic SDK in prod; scripted scenarios in the fake. Both emit through the same ToolPort. `tool_choice` is always auto (forced is rejected by Sonnet/Opus 5.5). */
  turn(req: { readonly system: string; readonly messages: readonly Json[]; readonly tools: readonly ToolSpec[]; readonly model: ModelId }, onText: (d: string) => void): Promise<ModelTurn>;
}
export interface ToolPort {
  list(): readonly ToolSpec[];
  /** Parses with the command's zod, applies policy, dispatches as Coach. commandId = f(runId, toolUseId): a retried tool call cannot double-write. */
  call(run: RunId, use: ToolUse): Promise<ToolOutcome>;
}
export interface RunDeps {
  readonly model: ModelPort;
  readonly tools: ToolPort;
  readonly emit: (e: RunEventBody) => Promise<void>;
  readonly spend: (turn: ModelTurn) => Promise<{ readonly runSpentMicros: number; readonly capped: boolean }>;
  readonly cancelRequested: () => Promise<boolean>;
  readonly clock: Clock;
}

/**
 * Advance a run until it finishes or needs the person. Re-entrant: on resume it rebuilds the transcript from stored events + tool results.
 * The cancel flag is checked between model calls and between tool calls, never inside a dispatch.
 */
export async function advanceRun(_deps: RunDeps, _run: RunRow): Promise<RunState> {
  // TODO loop:
  //   admission was done by the caller (quota.admit at run start).
  //   while not cancelled and not ceiling-hit:
  //     turn = model.turn(...)             -> emit text, spend(turn) -> usage event; if capped(ceiling) -> transition ceiling_hit
  //     for each toolUse: outcome = tools.call(run, use)
  //        needs_approval -> emit proposal; transition needs_person; RETURN (worker released)
  //        ask_question   -> emit question;  transition needs_person; RETURN
  //        result/refused -> feed back to model
  //     stop == end_turn -> emit artifact cards (one per Paper touched), done{workedMs, receiptCount}; finished_ok
  throw new Error("not implemented");
}
