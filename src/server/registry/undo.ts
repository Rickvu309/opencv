import { and, eq } from "drizzle-orm"
import {
  type Actor,
  type Receipt,
  type Touched,
  mayUndo,
  planUndo,
} from "../../domain/change/index.ts"
import type { CommandId, ReceiptId, RunId, UserId } from "../../domain/ids.ts"
import { type Refusal, type Result, err, ok } from "../../domain/result.ts"
import { type Clock, instantFromDate } from "../../domain/time.ts"
import { receipts } from "../db/schema/core.ts"
import type { LockedTx } from "../db/user-tx.ts"
import type { Plan } from "./dispatch.ts"
import { repositoryFor } from "./repositories.ts"

/**
 * The plan for `receipt.undo`. It is written as a new receipt that names the one it undoes,
 * so redo is the undo of an undo.
 */
export async function planReceiptUndo(
  tx: LockedTx,
  receiptId: ReceiptId,
  actor: Actor,
  clock: Clock,
): Promise<Result<Plan, Refusal>> {
  const receipt = await loadReceipt(tx, receiptId)
  if (!receipt) return err({ code: "not_found" })
  if (!mayUndo(actor, receipt)) return err({ code: "forbidden", reason: "not_own_receipt" })

  const changes: Plan["changes"][number][] = []
  const conflicts: string[] = []
  for (const aggregate of new Set(receipt.touched.map((t) => t.aggregate))) {
    const repo = repositoryFor(aggregate)
    const part = receipt.touched.filter((t) => t.aggregate === aggregate)
    const current = await repo.load(
      tx,
      part.map((t) => t.id),
    )
    const planned = planUndo(repo.kind, part, current, clock)
    if (planned.ok) changes.push({ repo, before: current, next: planned.value })
    else conflicts.push(...planned.error.paths)
  }
  if (conflicts.length > 0) return err({ code: "changed_since", paths: conflicts })
  return ok({ changes, result: { undid: receiptId }, undoes: receiptId })
}

async function loadReceipt(tx: LockedTx, id: ReceiptId): Promise<Receipt | null> {
  const [row] = await tx.db
    .select()
    .from(receipts)
    .where(and(eq(receipts.userId, tx.userId), eq(receipts.id, id)))
    .limit(1)
  if (!row) return null
  return {
    id: row.id as ReceiptId,
    userId: row.userId as UserId,
    commandId: row.commandId as CommandId,
    command: row.command,
    actor: row.actor as Actor,
    runId: row.runId as RunId | null,
    touched: row.touched as Touched[],
    undoes: row.undoes as ReceiptId | null,
    at: instantFromDate(row.createdAt),
  }
}
