import type { z } from "zod"
import type { ActorOf, Ctx } from "./ctx"
import type { RunId } from "./ids"

/**
 * The only thing the Coach knows about a bounded context. A context implements this once; the
 * Coach never imports apply/ or paper/. The composition root hands the Coach a list of surfaces.
 */
export type ContextName = "apply" | "paper"

export type CoachCtx = Ctx<ActorOf<"coach">>

export interface CoachSurface {
  readonly context: ContextName
  /** Tool set for one run. `never` operations are simply absent: the Coach cannot name them. */
  tools(): readonly ToolDef[]
  /** What this run did here, for the artifact card. Reads the context's own undo state. */
  changesOf(ctx: Ctx, runId: RunId): Promise<ContextChanges>
  /** Revert everything this run did here. Not atomic across contexts; see UndoReport. */
  undoRun(ctx: Ctx, runId: RunId): Promise<UndoReport>
}

export type ToolPolicy = "auto" | "confirm"

export interface ToolDef<I = unknown> {
  readonly name: string
  readonly description: string
  readonly input: z.ZodType<I>
  /** Decided per call: moving to Applied needs a person's click, moving to Maybe does not. */
  policy(input: I): ToolPolicy
  /** Sentence for the proposal card. Only called when policy is "confirm". */
  summarize(input: I): string
  /**
   * Opaque token captured when the proposal is made (a job version, a paper version).
   * `run` receives it back; a stale guard makes run refuse instead of writing.
   */
  guard(ctx: CoachCtx, input: I): Promise<string>
  run(ctx: CoachCtx, input: I, guard: string | null): Promise<ToolOutcome>
}

export type ToolOutcome =
  | { readonly ok: true; readonly forModel: unknown }
  | { readonly ok: false; readonly code: string; readonly forModel: unknown }

export interface ContextChanges {
  readonly context: ContextName
  readonly pending: number      // changes the person can still undo
  readonly settled: number      // changes already kept or reverted
  readonly lines: readonly string[]
}

export type UndoReport = {
  readonly context: ContextName
  readonly undone: number
  readonly skipped: readonly { readonly what: string; readonly why: "changed_since" | "already_undone" | "gone" }[]
}

/** Policy as declared on a contract. "never" means no Coach tool exists for it at all. */
export type PolicyDecl<I> = ToolPolicy | "never" | ((input: I) => ToolPolicy)

/**
 * A contract is the payload schema plus the Coach policy. It carries no commandId: a person's
 * comes from the Idempotency-Key header, the Coach's is derived from (runId, toolUseId).
 * The same object feeds the HTTP adapter and the tool builder, so there is one schema per operation.
 */
export interface Contract<I, P extends PolicyDecl<I> = PolicyDecl<I>> {
  readonly input: z.ZodType<I>
  readonly coach: P
  readonly describe: string
}
export function contract<I, const P extends PolicyDecl<I>>(c: Contract<I, P>): Contract<I, P> {
  return c
}
export type InputOf<C> = C extends { readonly input: z.ZodType<infer I> } ? I : never
/** The contract keys the Coach may call. Used to force a runner for each one. */
export type CoachKeys<C extends Record<string, { readonly coach: unknown }>> = {
  [K in keyof C]: C[K]["coach"] extends "never" ? never : K
}[keyof C]

/** Compile-time proof that two key sets are the same list. */
export type SameKeys<A, B> = [keyof A] extends [keyof B] ? ([keyof B] extends [keyof A] ? true : never) : never
