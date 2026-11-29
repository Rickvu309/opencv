/**
 * CALLER'S VIEW, Apply. Written before the types; src/apply/* was derived from this file.
 * Three callers: the HTTP adapter (person), the Coach tool runner, the board page load.
 */
import type { ActorOf, Ctx } from "../kernel/ctx"
import type { CommandId, JobId } from "../kernel/ids"
import { commandIdFor } from "../kernel/ids"
import type { ApplyModule, StageEntry } from "../apply"

type PersonCtx = Ctx<ActorOf<"person">>
type CoachCtxT = Ctx<ActorOf<"coach">>

/** 1. Board page load. open() reads AND sweeps; peek() only reads (focus refetch, Coach read_board). */
export async function loadBoard(apply: ApplyModule, ctx: PersonCtx) {
  const snap = await apply.open(ctx).open()
  return { version: snap.boardVersion, cards: snap.jobs, banner: snap.unseenSweeps }
}

/** 2. A drop. One call: validation, transaction, receipt, version bump. The caller never sees a receipt row. */
export async function onDrop(apply: ApplyModule, ctx: PersonCtx, key: CommandId, jobId: JobId, entry: StageEntry) {
  const r = await apply.open(ctx).move(key, { jobId, entry })
  if (!r.ok) return { toast: r.refusal.message }
  return { card: r.value, version: r.boardVersion, undoToken: r.receiptId }
}

/** 3. The toast's Undo. Refuses per field, not per job: a later note does not block it. */
export async function onUndo(apply: ApplyModule, ctx: PersonCtx, receiptId: Parameters<ReturnType<ApplyModule["open"]>["undo"]>[0]) {
  const r = await apply.open(ctx).undo(receiptId)
  return r.ok ? "Undone" : "This job changed since. Undo skipped."
}

/** 4. The Coach's tool call. Same facade, narrower type: no delete, no restore. */
export async function coachMoves(apply: ApplyModule, ctx: CoachCtxT, jobId: JobId) {
  const board = apply.open(ctx)
  const key = commandIdFor(ctx.actor.runId, ctx.actor.toolUseId)
  await board.move(key, { jobId, entry: { to: "maybe" } })
  // @ts-expect-error the Coach can never delete a job: the method does not exist on its board
  await board.delete(key, { jobId })
}
