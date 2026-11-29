import type { z } from "zod";
import type { CommandId, IdSource, PaperId, ProposalId, RunId, SnapshotId, ToolUseId, UserId } from "../ids.ts";
import type { Result, Refusal } from "../result.ts";
import type { Clock } from "../time.ts";
import type { AggregateKind, AggregateRow } from "./aggregate.ts";

/**
 * Who made a change. Never on the wire: the server derives it from the session, the run,
 * or the job that called dispatch. `why: "quiet"` on Not now is derived from `system`,
 * so neither a person nor the Coach can claim a quiet move.
 */
export type Actor =
  | { readonly kind: "person"; readonly userId: UserId }
  | { readonly kind: "coach"; readonly userId: UserId; readonly runId: RunId; readonly toolUseId: ToolUseId }
  | { readonly kind: "coach_approved"; readonly userId: UserId; readonly runId: RunId; readonly proposalId: ProposalId }
  | { readonly kind: "system"; readonly userId: UserId; readonly job: "quiet_sweep" };

/**
 * Side effects on state outside the command's aggregate, executed by the dispatch shell in
 * the same transaction. Effects create immutable rows only, so undo never has to reverse one.
 */
export type Effect =
  | { readonly kind: "paper.snapshot"; readonly paperId: PaperId; readonly snapshotId: SnapshotId; readonly purpose: "sent" }
  | { readonly kind: "paper.initDoc"; readonly paperId: PaperId; readonly docKind: "cv" | "letter" }
  | { readonly kind: "paper.copyDoc"; readonly from: PaperId; readonly to: PaperId };

export type CommandContext = { readonly clock: Clock; readonly ids: IdSource; readonly actor: Actor };

/** The rows a command sees: located ids map to their row; ids the command creates are added by run(). */
export type Slice<A> = ReadonlyMap<string, A>;

export type Outcome<A> = { readonly next: Slice<A>; readonly effects: readonly Effect[] };

/**
 * How the Coach sees a command. `never` means no tool is generated at all.
 * `policy` may depend on input (job.move to Applied or Closed needs confirmation).
 * The tool name and JSON Schema are derived from `name` and `input` in server/coach/tools.ts.
 */
export type CoachExposure<In> =
  | { readonly tool: "never" }
  | { readonly tool: "derive"; readonly describe: string; readonly policy: (input: In) => "auto" | "confirm" };

/**
 * One file per command, one object per file. Everything the person, the Coach, the sweep and
 * the HTTP route need is here; nothing about receipts, undo, idempotency or SQL is.
 *
 * - `input` is the business input only. CommandId, actor and version preconditions are
 *   envelope fields, so the Coach's tool schema never asks the model to invent a CommandId.
 * - `locate` names the existing rows to load and lock. Rows the command creates get ids from
 *   `ctx.ids`, which are deterministic per CommandId.
 * - `run` is pure. The browser runs it for the optimistic update; the server runs it in the
 *   transaction. The receipt is the diff of `slice` and `next`, computed by the kernel.
 */
export interface CommandSpec<Name extends string, A extends AggregateRow, In> {
  readonly name: Name;
  readonly aggregate: AggregateKind<A>;
  readonly input: z.ZodType<In>;
  locate(input: In): readonly string[];
  readonly coach: CoachExposure<In>;
  run(slice: Slice<A>, input: In, ctx: CommandContext): Result<Outcome<A>, Refusal>;
}

export function defineCommand<const Name extends string, A extends AggregateRow, In>(
  spec: CommandSpec<Name, A, In>,
): CommandSpec<Name, A, In> {
  return spec;
}

/** Erased form the registry holds. Method bivariance makes every CommandSpec assignable. */
export type AnyCommand = CommandSpec<string, AggregateRow, unknown>;

/**
 * Optimistic-concurrency precondition carried by the envelope. Proposal approval uses it:
 * the Coach proposed against job version 7; if the person moved the job since, approval
 * refuses with out_of_date instead of applying a stale intent.
 */
export type Expectation = { readonly id: string; readonly version: number };

/** What crosses HTTP into POST /api/commands/:name. Parsed by the registry, never trusted. */
export type CommandEnvelope = {
  readonly commandId: CommandId;
  readonly input: unknown;
  readonly expect?: readonly Expectation[];
};
