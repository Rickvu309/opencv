import type { ActorOf, Ctx } from "../kernel/ctx"
import type { PaperId } from "../kernel/ids"
import type { CoachSurface } from "../kernel/surface"
import type { CoachPaper, Library, PersonPaper } from "./handle"
import type { PaperPort } from "../kernel/ports"

export type { CoachPaper, PersonPaper, Library, PaperOutline, SuggestionOutcome } from "./handle"
export type { StepBatch, AppendOutcome, StepsSince, CoachOp, CoachOpResult, FitState, FitVerdict, SuggestionSelector, DocVersion } from "./shared"

/**
 * PUBLIC ENTRY of Paper. Owns: papers, paper_steps, paper_snapshots, coach_changes (the
 * per-run change ledger), paper_fit, the print route's data, its idempotency table, its migrations.
 */
export interface PaperModule {
  open(ctx: Ctx<ActorOf<"person">>, id: PaperId): Promise<PersonPaper | null>
  open(ctx: Ctx<ActorOf<"coach">>, id: PaperId): Promise<CoachPaper | null>
  library(ctx: Ctx<ActorOf<"person">>): Library
  /** Implements the kernel PaperPort that Apply consumes. */
  readonly port: PaperPort
  readonly surface: CoachSurface
}

export function createPaper(deps: { render: FitRenderer }): PaperModule {
  throw new Error("not implemented")
}

/** Chromium behind a queue. Receives a doc version, returns the measured verdict for the KEPT view. */
export interface FitRenderer {
  measure(paper: PaperId, version: number): Promise<{ fits: boolean; overflowPx: number; pages: number }>
}
