import type { Ctx, Db, SpendEntry, SpendPort } from "../kernel/ctx"
import type { Micros, RunId } from "../kernel/ids"
import type { QuotaStatus } from "./shared"

/**
 * Coach owns the usage ledger; every other context reports spend through SpendPort (Apply's
 * capture extraction does) and never reads it.
 *
 * Invariants
 *  - One row per model call, unique on (runId | capture key, callSeq): re-recording after a
 *    worker restart is a no-op, never a double charge.
 *  - Cost is computed from the response `usage` with a price table keyed by model id, in integer micros.
 *  - Admission is advisory: at most one non-terminal run per user (partial unique index), so two
 *    replicas cannot both admit at 99%. A running run finishes, bounded by RUN_CEILING.
 */
export interface Ledger extends SpendPort {
  /** Window read for quota; never includes other users. */
  status(ctx: Ctx): Promise<QuotaStatus>
  runCost(ctx: Ctx, runId: RunId): Promise<Micros>
}

export function priceOf(entry: SpendEntry): Micros {
  throw new Error("not implemented") // TODO: table[model]: in/cached/out per MTok -> micros, rounded up
}

/** Built first in the composition root: Apply needs it as its SpendPort, Coach needs it for admission. */
export function createLedger(db: Db): Ledger {
  throw new Error("not implemented")
}
