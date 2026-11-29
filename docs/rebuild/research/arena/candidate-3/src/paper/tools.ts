import type { CoachCtx, ToolDef } from "../kernel/surface"
import type { PaperId } from "../kernel/ids"
import type { CoachPaper } from "./handle"

/**
 * Paper's Coach tool set. Written by hand because it is five tools, not a table: read_paper,
 * edit_paper (CoachOp[]), check_fit, duplicate_paper, undo is NOT a tool (the person clicks it).
 * All "auto": the safety is that every edit lands as a suggestion the person can Undo or Keep.
 * No delete, no keep, no rename tool exists.
 */
export function paperTools(open: (ctx: CoachCtx, id: PaperId) => Promise<CoachPaper | null>): readonly ToolDef[] {
  throw new Error("not implemented")
  // TODO: edit_paper.run -> paper.apply(commandIdFor(runId, toolUseId), ops) ; results are model-visible,
  //       an `out_of_date` result carries `current` so the model re-reads without another call.
  //       check_fit.run -> paper.checkFit(8000); a "stale" state is returned as-is, never awaited forever.
}
