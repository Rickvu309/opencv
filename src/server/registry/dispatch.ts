import { createHash } from "node:crypto"
import { type SQLWrapper, eq, sql } from "drizzle-orm"
import type { z } from "zod"
import {
  type Actor,
  type AggregateRow,
  CommandEnvelope,
  type CommandResponse,
  type Json,
  ReadEnvelope,
  type Slice,
  type Touched,
  UNDO_COMMAND,
  UndoInput,
  diffRow,
} from "../../domain/change/index.ts"
import {
  type CommandId,
  type ReceiptId,
  type UserId,
  idSourceFor,
  stableStringify,
  uuidV5,
} from "../../domain/ids.ts"
import { commandByName, readByName } from "../../domain/registry.ts"
import { type Refusal, type Result, err, ok } from "../../domain/result.ts"
import type { Clock } from "../../domain/time.ts"
import type { Db } from "../db/client.ts"
import { receipts, userClock } from "../db/schema/core.ts"
import {
  type LockedTx,
  type PriorReceipt,
  priorReceipt,
  userRead,
  LineFull,
  withUserTx,
} from "../db/user-tx.ts"
import { pulseNotify } from "../pulse.ts"
import { type AnyRepository, repositoryFor } from "./repositories.ts"
import { planReceiptUndo } from "./undo.ts"

/** What a command or an undo wants written, before the dispatcher diffs it. */
export type Plan = {
  readonly changes: readonly {
    readonly repo: AnyRepository
    readonly before: Slice<AggregateRow>
    readonly next: Slice<AggregateRow>
  }[]
  readonly result: Json
  readonly undoes: ReceiptId | null
}

export type Dispatched = { readonly response: CommandResponse; readonly replayed: boolean }

/**
 * The one door for row writes. It parses the envelope, then inside the person's lock it
 * replays a known command id, runs the pure command, diffs old against new rows, writes the
 * receipt, bumps the clock and sends the pulse, all in one transaction.
 */
export async function dispatch(
  db: Db,
  name: string,
  body: unknown,
  actor: Actor,
  clock: Clock,
): Promise<Result<Dispatched, Refusal>> {
  const prepared = prepare(name, body, actor, clock)
  if (!prepared.ok) return prepared
  const { plan, ...meta } = prepared.value
  return inUserTx(db, actor, clock, meta, plan)
}

/**
 * The same door inside a transaction that already holds the person's lock, for a writer that
 * sends several commands at once, such as the quiet sweep.
 */
export async function dispatchInTx(
  tx: LockedTx,
  name: string,
  body: unknown,
  actor: Actor,
  clock: Clock,
): Promise<Result<Dispatched, Refusal>> {
  const prepared = prepare(name, body, actor, clock)
  if (!prepared.ok) return prepared
  const { plan, ...meta } = prepared.value
  const inputHash = hashInput(meta.input)
  const prior = await priorReceipt(tx, meta.commandId)
  if (prior) return replayOf(prior, meta.name, inputHash)
  const planned = await plan(tx)
  if (!planned.ok) return planned
  const response = await commit(tx, { ...meta, inputHash, actor, clock }, planned.value)
  return ok({ response, replayed: false })
}

type Planner = (tx: LockedTx) => Promise<Result<Plan, Refusal>>

function prepare(
  name: string,
  body: unknown,
  actor: Actor,
  clock: Clock,
): Result<Meta & { readonly plan: Planner }, Refusal> {
  const envelope = CommandEnvelope.safeParse(body)
  if (!envelope.success) return err(schemaRefusal(envelope.error, []))
  const { commandId, expect = [] } = envelope.data

  if (name === UNDO_COMMAND) {
    const input = UndoInput.safeParse(envelope.data.input)
    if (!input.success) return err(schemaRefusal(input.error, ["input"]))
    return ok({
      name,
      commandId,
      input: input.data,
      plan: (tx) => planReceiptUndo(tx, input.data.receiptId, actor, clock),
    })
  }

  const command = commandByName(name)
  if (!command) return err({ code: "not_found" })
  const input = command.input.safeParse(envelope.data.input)
  if (!input.success) return err(schemaRefusal(input.error, ["input"]))
  if (actor.kind === "coach" && command.coach.tool === "never") {
    return err({ code: "forbidden", reason: "coach_never" })
  }

  return ok({
    name,
    commandId,
    input: input.data,
    plan: async (tx) => {
      const repo = repositoryFor(command.aggregate.name)
      const refusal = await repo.refuse?.(tx, command.name, input.data)
      if (refusal) return err(refusal)
      const slice = live(await repo.load(tx, command.locate(input.data)))
      for (const e of expect) {
        const row = slice.get(e.id)
        if (!row) return err({ code: "not_found" })
        if (row.version !== e.version) {
          return err({ code: "out_of_date", id: e.id, expected: e.version, actual: row.version })
        }
      }
      const outcome = command.run(slice, input.data, {
        clock,
        ids: idSourceFor(actor.userId, commandId),
        actor,
      })
      if (!outcome.ok) return outcome
      const refused = await repo.refuseNext?.(tx, slice, outcome.value.next)
      if (refused) return err(refused)
      await repo.beforeWrites?.(tx, slice, outcome.value.next, clock.now)
      return ok({
        changes: [{ repo, before: slice, next: outcome.value.next }],
        result: outcome.value.result,
        undoes: null,
      })
    },
  })
}

/** POST /api/reads/:name. Reads take no lock and never see retired rows. */
export async function dispatchRead(
  db: Db,
  name: string,
  body: unknown,
  userId: UserId,
): Promise<Result<Json, Refusal>> {
  const read = readByName(name)
  if (!read) return err({ code: "not_found" })
  const envelope = ReadEnvelope.safeParse(body)
  if (!envelope.success) return err(schemaRefusal(envelope.error, []))
  const input = read.input.safeParse(envelope.data.input)
  if (!input.success) return err(schemaRefusal(input.error, ["input"]))
  const repo = repositoryFor(read.aggregate.name)
  const slice = live(await repo.load(userRead(db, userId), read.locate(input.data)))
  return read.view(slice, input.data)
}

type Meta = { readonly name: string; readonly commandId: CommandId; readonly input: unknown }

async function inUserTx(
  db: Db,
  actor: Actor,
  clock: Clock,
  meta: Meta,
  plan: Planner,
): Promise<Result<Dispatched, Refusal>> {
  const inputHash = hashInput(meta.input)
  const replay = (prior: PriorReceipt) => replayOf(prior, meta.name, inputHash)
  const attempt = () =>
    withUserTx(db, actor.userId, meta.commandId, async (tx, prior) => {
      if (prior) return replay(prior)
      const planned = await plan(tx)
      if (!planned.ok) {
        // A refusal can come from the state a same-id writer left during the lock wait.
        const late = await priorReceipt(tx, meta.commandId)
        return late ? replay(late) : planned
      }
      const response = await commit(tx, { ...meta, inputHash, actor, clock }, planned.value)
      return ok({ response, replayed: false })
    })

  try {
    return await attempt()
  } catch (error) {
    if (error instanceof LineFull) return err({ code: "too_fast", retryAfterMs: 1000 })
    if (!isIdTaken(error)) throw error
  }
  // The clash came from a writer of the same command id that committed during the lock wait,
  // and the retry replays its receipt.
  try {
    return await attempt()
  } catch (error) {
    if (isIdTaken(error)) return err({ code: "idempotency_mismatch" })
    throw error
  }
}

const hashInput = (input: unknown) =>
  createHash("sha256").update(stableStringify(input)).digest("hex")

function replayOf(
  prior: PriorReceipt,
  name: string,
  inputHash: string,
): Result<Dispatched, Refusal> {
  return prior.command === name && prior.inputHash === inputHash
    ? ok({ response: prior.response as CommandResponse, replayed: true })
    : err({ code: "idempotency_mismatch" })
}

async function commit(
  tx: LockedTx,
  meta: Meta & { readonly inputHash: string; readonly actor: Actor; readonly clock: Clock },
  plan: Plan,
): Promise<CommandResponse> {
  const touched: Touched[] = []
  const writes: SQLWrapper[] = []
  for (const change of plan.changes) {
    const changed = new Map<string, AggregateRow>()
    for (const [id, row] of change.next) {
      const diff = diffRow(change.repo.kind, change.before.get(id) ?? null, row)
      if (!diff) continue
      touched.push(diff)
      changed.set(id, row)
    }
    writes.push(...change.repo.writes(tx, change.before, changed))
  }

  const prev = tx.boardVersion
  const version = touched.length > 0 ? prev + 1 : prev

  const receiptId = uuidV5(`receipt:${tx.userId}:${meta.commandId}`) as ReceiptId
  const response: CommandResponse = { receiptId, result: plan.result, board: { version, prev } }
  const insertReceipt = tx.db.insert(receipts).values({
    id: receiptId,
    userId: tx.userId,
    commandId: meta.commandId,
    command: meta.name,
    inputHash: meta.inputHash,
    actor: meta.actor,
    runId: meta.actor.kind === "coach" ? meta.actor.runId : null,
    touched,
    undoes: plan.undoes,
    response,
    boardVersion: version,
  })
  if (version === prev) {
    await insertReceipt
  } else {
    // Each round trip here is spent holding the person's lock, so the row writes, the receipt,
    // the clock bump and the pulse go to Postgres as one statement.
    const bumpClock = tx.db
      .update(userClock)
      .set({ boardVersion: version })
      .where(eq(userClock.userId, tx.userId))
    const steps = [...writes, insertReceipt, bumpClock].map(
      (step, i) => sql`${sql.raw(`w${i}`)} as ${step}`,
    )
    await tx.db.execute(
      sql`with ${sql.join(steps, sql`, `)} ${pulseNotify(tx.userId, { kind: "clock", version })}`,
    )
  }
  return response
}

/** A clash on the receipt's command id or on a created row's id, both derived from the command id. */
function isIdTaken(error: unknown): boolean {
  const cause = (error instanceof Error && error.cause) || error
  const { code, constraint } = cause as { code?: unknown; constraint?: unknown }
  return (
    code === "23505" &&
    typeof constraint === "string" &&
    (constraint === "receipts_user_command" || constraint.endsWith("_pkey"))
  )
}

function live<A extends AggregateRow>(rows: Map<string, A>): Map<string, A> {
  return new Map([...rows].filter(([, row]) => row.deletedAt === null))
}

function schemaRefusal(error: z.ZodError, prefix: readonly string[]): Refusal {
  const issue = error.issues[0]
  return {
    code: "schema",
    path: [...prefix, ...(issue?.path ?? []).map(String)].join("."),
    message: issue?.message ?? "Invalid input",
  }
}
