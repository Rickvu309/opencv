import { z } from "zod"
import { type CommandId, ReceiptId, type RunId, type UserId } from "../ids.ts"
import { type Refusal, type Result, err, ok } from "../result.ts"
import type { Clock, Instant } from "../time.ts"
import type { Actor, AggregateKind, AggregateRow, Slice } from "./define.ts"
import { type Touched, diffFields, jsonEqual, readPath, toJson, writePaths } from "./diff.ts"

export const UNDO_COMMAND = "receipt.undo"
export const UndoInput = z.strictObject({ receiptId: ReceiptId })
export type UndoInput = z.infer<typeof UndoInput>

/** Written in the same transaction as the change it records. */
export type Receipt = {
  readonly id: ReceiptId
  readonly userId: UserId
  readonly commandId: CommandId
  readonly command: string
  readonly actor: Actor
  readonly runId: RunId | null
  readonly touched: readonly Touched[]
  readonly undoes: ReceiptId | null
  readonly at: Instant
}

/** A person may undo any of their receipts. The Coach may undo only its own run's. */
export function mayUndo(actor: Actor, receipt: Receipt): boolean {
  switch (actor.kind) {
    case "person":
      return actor.userId === receipt.userId
    case "coach":
      return actor.userId === receipt.userId && receipt.runId === actor.runId
    case "system":
      return false
  }
}

/**
 * The rows that undo one aggregate's part of a receipt, from the rows as they are now.
 * An updated path is restored only if every path still reads its `after` value. A created
 * row is retired only if it is untouched. Anything else refuses with changed_since.
 */
export function planUndo<A extends AggregateRow>(
  kind: AggregateKind<A>,
  touched: readonly Touched[],
  current: Slice<A>,
  clock: Clock,
): Result<Slice<A>, Extract<Refusal, { code: "changed_since" }>> {
  const next = new Map<string, A>()
  const conflicts: string[] = []
  for (const t of touched) {
    if (t.aggregate !== kind.name) continue
    const at = `${kind.name}[${t.id}]`
    const row = current.get(t.id)
    if (!row) {
      conflicts.push(at)
      continue
    }
    if (t.change.kind === "created") {
      const created = t.change.after as unknown as A
      const drift = diffFields(kind, created, row)
      if (drift.length > 0) conflicts.push(...drift.map((f) => `${at}.${f.path}`))
      else next.set(t.id, { ...row, deletedAt: clock.now })
      continue
    }
    const moved = t.change.fields.filter((f) => !jsonEqual(readPath(toJson(row), f.path), f.after))
    if (moved.length > 0) conflicts.push(...moved.map((f) => `${at}.${f.path}`))
    else next.set(t.id, writePaths(row, t.change.fields, "back"))
  }
  return conflicts.length > 0 ? err({ code: "changed_since", paths: conflicts }) : ok(next)
}
