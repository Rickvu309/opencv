import { z } from "zod"
import {
  CommandId,
  type IdSource,
  type ReceiptId,
  type RunId,
  type ToolUseId,
  type UserId,
} from "../ids.ts"
import type { StepCopy } from "../coach/events.ts"
import type { Refusal, Result } from "../result.ts"
import type { Clock, Instant } from "../time.ts"

export type Json =
  | null
  | boolean
  | number
  | string
  | readonly Json[]
  | { readonly [key: string]: Json }

/** Every row a command can change. The repository bumps `version` on each save. */
export type AggregateRow = {
  readonly id: string
  readonly version: number
  readonly deletedAt: Instant | null
}

export interface AggregateKind<A extends AggregateRow> {
  readonly name: string
  /** Array fields of `{ id }` entities, diffed per entity id. */
  readonly keyed: readonly string[]
  /** Columns every write touches. Left out of receipts so undo compares only real fields. */
  readonly volatile: readonly string[]
  /** Phantom marker that ties the kind to its row type. */
  readonly row?: A
}

export function defineAggregate<A extends AggregateRow>(spec: {
  readonly name: string
  readonly keyed?: readonly (keyof A & string)[]
  readonly volatile?: readonly (keyof A & string)[]
}): AggregateKind<A> {
  return {
    name: spec.name,
    keyed: spec.keyed ?? [],
    volatile: ["version", ...(spec.volatile ?? [])],
  }
}

/** Who made a change. Never on the wire: the server derives it from the session, the run or the job. */
export type Actor =
  | { readonly kind: "person"; readonly userId: UserId }
  | {
      readonly kind: "coach"
      readonly userId: UserId
      readonly runId: RunId
      readonly toolUseId: ToolUseId
    }
  | { readonly kind: "system"; readonly userId: UserId; readonly job: string }

export type CommandContext = {
  readonly clock: Clock
  readonly ids: IdSource
  readonly actor: Actor
}

/** Rows by id. A command sees the located rows and returns only the rows it changed or created. */
export type Slice<A> = ReadonlyMap<string, A>

export type Outcome<A> = { readonly next: Slice<A>; readonly result: Json }

/**
 * `never` generates no Coach tool. `policy` may depend on the input. A `confirm` call becomes a
 * Proposal, and `propose` writes its line from the rows it would change.
 */
export type CoachExposure<In, A extends AggregateRow = AggregateRow> =
  | { readonly tool: "never" }
  | {
      readonly tool: "derive"
      readonly describe: string
      policy(input: In): "auto" | "confirm"
      /** The Run step once an `auto` call is done, as data for `web/i18n/coach.ts`. */
      step?(input: In): StepCopy
      propose?(input: In, rows: Slice<A>): StepCopy
    }

/**
 * One object per command. `run` is pure: the browser runs it for the optimistic update and
 * the server runs it inside the user's transaction. The receipt is the diff of what it returns.
 */
export interface CommandSpec<Name extends string, A extends AggregateRow, In> {
  readonly name: Name
  readonly aggregate: AggregateKind<A>
  readonly input: z.ZodType<In>
  readonly coach: CoachExposure<In, A>
  locate(input: In): readonly string[]
  run(slice: Slice<A>, input: In, ctx: CommandContext): Result<Outcome<A>, Refusal>
}

export function defineCommand<const Name extends string, A extends AggregateRow, In>(
  spec: CommandSpec<Name, A, In>,
): CommandSpec<Name, A, In> {
  return spec
}

export type AnyCommand = CommandSpec<string, AggregateRow, unknown>

/** A read loads the located rows, retired ones left out, and shapes them with a pure `view`. */
export interface ReadSpec<Name extends string, A extends AggregateRow, In> {
  readonly name: Name
  readonly aggregate: AggregateKind<A>
  readonly input: z.ZodType<In>
  locate(input: In): readonly string[]
  view(slice: Slice<A>, input: In): Result<Json, Refusal>
}

export function defineRead<const Name extends string, A extends AggregateRow, In>(
  spec: ReadSpec<Name, A, In>,
): ReadSpec<Name, A, In> {
  return spec
}

export type AnyRead = ReadSpec<string, AggregateRow, unknown>

/** A version precondition: refuse with out_of_date unless the row is still at this version. */
export const Expectation = z.strictObject({
  id: z.string(),
  version: z.number().int().nonnegative(),
})
export type Expectation = z.infer<typeof Expectation>

/** What crosses HTTP into POST /api/commands/:name. The id and preconditions never sit in `input`. */
export const CommandEnvelope = z.strictObject({
  commandId: CommandId,
  input: z.unknown(),
  expect: z.array(Expectation).optional(),
})
export type CommandEnvelope = z.infer<typeof CommandEnvelope>

export const ReadEnvelope = z.strictObject({ input: z.unknown() })

export type CommandResponse = {
  readonly receiptId: ReceiptId
  readonly result: Json
  readonly board: { readonly version: number; readonly prev: number }
}
