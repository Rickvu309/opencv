import type { CoachCtx, CoachSurface, ToolDef } from "../kernel/surface"
import type { CoachKeys } from "../kernel/surface"
import type { CoachBoard } from "./board"
import { applyContracts, type ApplyContracts } from "./contracts"

/**
 * One runner per Coach-callable contract key. `Record<CoachKeys<...>, ...>` makes the list
 * exhaustive: add a contract with coach != "never" and this file stops compiling until it has a runner.
 */
type Runners = { [K in CoachKeys<ApplyContracts>]: (board: CoachBoard, ctx: CoachCtx, input: never) => Promise<unknown> }

export function applyTools(open: (ctx: CoachCtx) => CoachBoard): readonly ToolDef[] {
  throw new Error("not implemented")
  // TODO: for each key in CoachKeys: ToolDef {
  //   name: `job_${key}` (snake), input: applyContracts[key].input,
  //   policy: typeof c.coach === "function" ? c.coach(input) : c.coach,
  //   guard: reads the job's current `version` (proposal is refused if it moved),
  //   run: commandId = commandIdFor(ctx.actor.runId, ctx.actor.toolUseId); board[key](commandId, input)
  // }
  // `capture` and `peek` become read tools with policy "auto" and no receipt.
}

export const _contractsSeen = applyContracts
export type _Runners = Runners
export type _Surface = CoachSurface
