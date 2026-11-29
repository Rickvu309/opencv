import type { Ctx } from "./ctx"
import type { CommandId, Instant, PaperId } from "./ids"

/**
 * Cross-context ports live in the kernel so each is declared exactly once. The CONSUMER
 * (Apply) is who shaped it; the PROVIDER (Paper) implements it. Neither imports the other.
 * Every method joins ctx.tx when set (same-transaction composition inside one Postgres).
 */
export interface PaperPort {
  /** Idempotent on `key`: freezing twice returns the same revision. */
  freezeSent(ctx: Ctx, paperId: PaperId, key: CommandId): Promise<{ readonly revisionId: string; readonly title: string; readonly at: Instant } | null>
  /** Deleted Papers come back as "deleted", unknown ones are absent. Drives the CV chip. */
  lookup(ctx: Ctx, ids: readonly PaperId[]): Promise<ReadonlyMap<PaperId, { readonly title: string } | "deleted">>
  /** Idempotent on `key`: a replay returns the copy made the first time. */
  duplicate(ctx: Ctx, source: PaperId, key: CommandId, title: string): Promise<PaperId | null>
}
