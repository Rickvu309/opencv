import { createHash } from "node:crypto"
import { and, eq } from "drizzle-orm"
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
import { type LockedTx, userRead, withUserTx } from "../db/user-tx.ts"
import { publish } from "../pulse.ts"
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
  const envelope = CommandEnvelope.safeParse(body)
  if (!envelope.success) return err(schemaRefusal(envelope.error, []))
  const { commandId, expect = [] } = envelope.data

  if (name === UNDO_COMMAND) {
    const input = UndoInput.safeParse(envelope.data.input)
    if (!input.success) return err(schemaRefusal(input.error, ["input"]))
    return inUserTx(db, actor, clock, { name, commandId, input: input.data }, (tx) =>
      planReceiptUndo(tx, input.data.receiptId, actor, clock),
    )
  }

  const command = commandByName(name)
  if (!command) return err({ code: "not_found" })
  const input = command.input.safeParse(envelope.data.input)
  if (!input.success) return err(schemaRefusal(input.error, ["input"]))
  if (actor.kind === "coach" && command.coach.tool === "never") {
    return err({ code: "forbidden", reason: "coach_never" })
  }

  return inUserTx(db, actor, clock, { name, commandId, input: input.data }, async (tx) => {
    const repo = repositoryFor(command.aggregate.name)
    const slice = live(await repo.load(tx, command.locate(input.data)))
    for (const e of expect) {
      const row = slice.get(e.id)
      if (!row) return err({ code: "not_found" })
      if (row.version !== e.version) {
        return err({ code: "out_of_date", id: e.id, expected: e.version, actual: row.version })
      }
    }
    const outcome = command.run(slice, input.data, { clock, ids: idSourceFor(commandId), actor })
    if (!outcome.ok) return outcome
    return ok({
      changes: [{ repo, before: slice, next: outcome.value.next }],
      result: outcome.value.result,
      undoes: null,
    })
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
  plan: (tx: LockedTx) => Promise<Result<Plan, Refusal>>,
): Promise<Result<Dispatched, Refusal>> {
  const inputHash = createHash("sha256").update(stableStringify(meta.input)).digest("hex")
  return withUserTx(db, actor.userId, async (tx) => {
    const [prior] = await tx.db
      .select({
        command: receipts.command,
        inputHash: receipts.inputHash,
        response: receipts.response,
      })
      .from(receipts)
      .where(and(eq(receipts.userId, tx.userId), eq(receipts.commandId, meta.commandId)))
      .limit(1)
    if (prior) {
      if (prior.command !== meta.name || prior.inputHash !== inputHash)
        return err({ code: "idempotency_mismatch" })
      return ok({ response: prior.response as CommandResponse, replayed: true })
    }
    const planned = await plan(tx)
    if (!planned.ok) return planned
    const response = await commit(tx, { ...meta, inputHash, actor, clock }, planned.value)
    return ok({ response, replayed: false })
  })
}

async function commit(
  tx: LockedTx,
  meta: Meta & { readonly inputHash: string; readonly actor: Actor; readonly clock: Clock },
  plan: Plan,
): Promise<CommandResponse> {
  const touched: Touched[] = []
  for (const change of plan.changes) {
    const changed = new Map<string, AggregateRow>()
    for (const [id, row] of change.next) {
      const diff = diffRow(change.repo.kind, change.before.get(id) ?? null, row)
      if (!diff) continue
      touched.push(diff)
      changed.set(id, row)
    }
    if (changed.size > 0) await change.repo.save(tx, change.before, changed)
  }

  const prev = tx.boardVersion
  const version = touched.length > 0 ? prev + 1 : prev
  if (version !== prev) {
    await tx.db
      .update(userClock)
      .set({ boardVersion: version })
      .where(eq(userClock.userId, tx.userId))
  }

  const receiptId = uuidV5(`receipt:${tx.userId}:${meta.commandId}`) as ReceiptId
  const response: CommandResponse = { receiptId, result: plan.result, board: { version, prev } }
  await tx.db.insert(receipts).values({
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
  if (version !== prev) await publish(tx, { kind: "clock", version })
  return response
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
