import type { Ctx, ActorOf } from "../kernel/ctx"
import type { ChatId, RunId } from "../kernel/ids"
import type { CoachSurface } from "../kernel/surface"
import type { Ledger } from "./ledger"
import type { RunEvent, RunState } from "./shared"

/** The model behind the loop. Real = Anthropic SDK; Fake = scripted scenarios. Same events, same tools. */
export interface ModelRuntime {
  /** One streamed model call. `callSeq` is persisted so a replay resumes after the last completed call. */
  call(input: { readonly runId: RunId; readonly callSeq: number; readonly system: string; readonly history: readonly unknown[]; readonly tools: readonly { name: string; schema: unknown }[] }): AsyncIterable<ModelPiece>
}
export type ModelPiece =
  | { readonly t: "text"; readonly delta: string }
  | { readonly t: "tool_use"; readonly toolUseId: string; readonly name: string; readonly input: unknown }
  | { readonly t: "usage"; readonly inputTokens: number; readonly cachedInputTokens: number; readonly outputTokens: number }

export interface RunStore {
  load(runId: RunId): Promise<{ readonly state: RunState; readonly chatId: ChatId; readonly lastCallSeq: number; readonly cancelRequested: boolean }>
  /** Appends in one statement that assigns the next dense seq. */
  append(runId: RunId, event: RunEvent): Promise<number>
  setState(runId: RunId, state: RunState): Promise<void>
}

export interface RunDeps {
  readonly store: RunStore
  readonly model: ModelRuntime
  readonly surfaces: readonly CoachSurface[]
  readonly ledger: Ledger
}

/**
 * Worker entry (pg-boss job "coach.run"). Safe to invoke twice for one runId.
 *
 *   state = store.load(runId); if terminal -> return                       (idempotent)
 *   claim: queued -> running
 *   loop:
 *     if cancelRequested or ceiling hit -> setState(cancelled/capped) ; return
 *     for piece of model.call({callSeq: lastCallSeq + 1, ...}):            (callSeq persisted per completed call)
 *       text   -> buffer, flush every ~250 ms as one `text` event
 *       usage  -> ledger.record(ctx, {runId, callSeq, ...}); append `usage`
 *       tool_use -> find ToolDef by name across surfaces;
 *            key = commandIdFor(runId, toolUseId)                          (replay-safe: facades dedupe on it)
 *            policy = def.policy(input)
 *            "auto"    -> def.run(coachCtx, input, null)
 *            "confirm" -> guard = def.guard(...); append `proposal`; setState(waiting on proposal); RETURN
 *                         (continuation is enqueued by decide(); the job does not sleep)
 *            ask_question -> append `question`; setState(waiting on question); RETURN
 *     if model stopped without tool_use -> break
 *   artifact: surfaces.map(s => s.changesOf(ctx, runId)) -> append `artifact`
 *   append `done`; setState(done)
 * On any thrown error: append `error`, setState(failed). Tool refusals are model-visible results, not throws.
 */
export async function executeRun(deps: RunDeps, ctx: Ctx<ActorOf<"coach">>, runId: RunId): Promise<void> {
  throw new Error("not implemented")
}
