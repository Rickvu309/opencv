/**
 * Branded identifiers. Every context imports these; none re-declares them.
 * The brand is a phantom property, so a JobId cannot be passed where a PaperId is wanted.
 */
declare const brand: unique symbol
export type Brand<T, B extends string> = T & { readonly [brand]: B }

export type UserId = Brand<string, "UserId">
export type JobId = Brand<string, "JobId">
export type PaperId = Brand<string, "PaperId">
export type BlockId = Brand<string, "BlockId">
export type ChatId = Brand<string, "ChatId">
export type RunId = Brand<string, "RunId">
/** Id the model gave one tool_use block. Stable across a worker restart that replays the run. */
export type ToolUseId = Brand<string, "ToolUseId">
/** Idempotency key. Person actions mint a UUID; Coach and System derive it (see commandIdFor). */
export type CommandId = Brand<string, "CommandId">
/** One suggestion (one tool call's edit). Derived, never random: see changeIdFor. */
export type ChangeId = Brand<string, "ChangeId">

/** Money in micro-dollars (1e-6 USD). Integer. Ledger rows, plan budgets and run ceilings all use it. */
export type Micros = Brand<number, "Micros">

/** Calendar date in the user's zone, "2026-12-05". Only kernel/time.ts converts it to a Date. */
export type LocalDate = Brand<string, "LocalDate">
/** ISO-8601 UTC instant. */
export type Instant = Brand<string, "Instant">

/**
 * Invariant: the same (run, tool call) always yields the same CommandId, so a worker that
 * crashes after a facade committed and before the run event was written re-issues the call
 * and the facade replays instead of writing twice.
 */
export function commandIdFor(runId: RunId, toolUseId: ToolUseId): CommandId {
  throw new Error("not implemented") // TODO: `${runId}:${toolUseId}`
}

/** Sweep ids hang off the job's version, so a second sweep of the same state is a replay. */
export function sweepCommandId(jobId: JobId, jobVersion: number): CommandId {
  throw new Error("not implemented") // TODO: `sweep:${jobId}:${jobVersion}`
}

/**
 * One tool call can emit several ops; each op's ChangeId is derived from the call and its
 * index. Replaying the call re-derives the same ids, finds the marks already in the document
 * and reports the stored result instead of writing a second suggestion.
 */
export function changeIdFor(commandId: CommandId, opIndex: number): ChangeId {
  throw new Error("not implemented") // TODO: `${commandId}#${opIndex}`
}
