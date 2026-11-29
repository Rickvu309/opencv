/**
 * CALLER'S VIEW, Paper. Three callers: the tab's sync loop (person), the Coach tool runner,
 * and the run card's "Undo changes".
 */
import type { ActorOf, Ctx } from "../kernel/ctx"
import type { CommandId, PaperId, RunId } from "../kernel/ids"
import { commandIdFor } from "../kernel/ids"
import type { PaperModule, StepBatch } from "../paper"

type PersonCtx = Ctx<ActorOf<"person">>
type CoachCtxT = Ctx<ActorOf<"coach">>

/** 1. Every 300-500 ms the tab sends what it typed. The module owns the log, the version and the replay rule. */
export async function sync(paper: PaperModule, ctx: PersonCtx, id: PaperId, batch: StepBatch) {
  const doc = await paper.open(ctx, id)
  if (!doc) return { status: 404 }
  const r = await doc.steps.append(batch)
  if (r.ok) return { status: 200, version: r.version }
  // "behind" carries the steps to rebase over; "reset" means the log was pruned past this client.
  return r.reason === "behind" ? { status: 409, missing: r.missing } : { status: 409, reload: true }
}

/** 2. A Coach tool call. Ops in, per-op results out, one step batch, one version bump. */
export async function coachEdits(paper: PaperModule, ctx: CoachCtxT, id: PaperId) {
  const doc = await paper.open(ctx, id)
  if (!doc) return null
  const results = await doc.apply(commandIdFor(ctx.actor.runId, ctx.actor.toolUseId), [
    { op: "replace_text", blockId: "b_12" as never, expect: "three", replace: "3" },
  ])
  // @ts-expect-error the Coach cannot Keep its own suggestion: only the person's handle has keep()
  await doc.suggestions.keep({ by: "run", runId: ctx.actor.runId })
  return results
}

/** 3. Undo changes on a run card, and Keep on one change. */
export async function undoRun(paper: PaperModule, ctx: PersonCtx, id: PaperId, runId: RunId) {
  const doc = await paper.open(ctx, id)
  return doc?.suggestions.revert({ by: "run", runId })
}
export async function keepOne(paper: PaperModule, ctx: PersonCtx, id: PaperId, key: CommandId) {
  const doc = await paper.open(ctx, id)
  const fit = await doc?.fit.state()
  return { fit, kept: await doc?.suggestions.keep({ by: "all" }) }
}
