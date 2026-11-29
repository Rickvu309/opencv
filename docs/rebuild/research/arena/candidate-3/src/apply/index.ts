import type { ActorOf, Ctx } from "../kernel/ctx"
import type { CoachSurface } from "../kernel/surface"
import type { CoachBoard, PersonBoard } from "./board"
import type { ApplyDeps } from "./ports"

export type { PersonBoard, CoachBoard, Receipted, UndoOutcome, CaptureOutcome, JobDetail } from "./board"
export type { ApplyDeps, PaperPort } from "./ports"
export type { ReceiptId } from "./receipts"
export type { StageEntry, StageId, BoardSnapshot, JobCard } from "./shared"

/**
 * PUBLIC ENTRY of the Apply context (server). Everything else in src/apply/ is importable only
 * from this folder (lint rule: no deep imports into a context). Owns: jobs, steps, interviews,
 * apply_receipts, board_version, its idempotency table, its migrations. Nobody else writes them.
 */
export interface ApplyModule {
  /** The person gets everything. Overload order matters: Actor narrowing picks the board type. */
  open(ctx: Ctx<ActorOf<"person">>): PersonBoard
  open(ctx: Ctx<ActorOf<"coach">>): CoachBoard
  /** Tools + run undo for the Coach. The Coach holds this, never the module. */
  readonly surface: CoachSurface
}

export function createApply(deps: ApplyDeps): ApplyModule {
  throw new Error("not implemented")
}
