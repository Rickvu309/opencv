import type { LedgerEntry, ModelId } from "../../domain/coach/index.ts";
import type { UserId } from "../../domain/ids.ts";
import type { Week } from "../../domain/time.ts";
import type { Tx } from "../db/index.ts";

/**
 * Cost from the response's `usage` (input_tokens, output_tokens, cache_read_input_tokens,
 * cache_creation_input_tokens) and the PRICES row valid at the call time. Stored per row, so a
 * later price change never rewrites history.
 */
export function costMicros(model: ModelId, usage: LedgerEntry["usage"], at: string): number {
  void model;
  void usage;
  void at;
  throw new Error("not implemented");
}

/** Insert ... ON CONFLICT (purpose, call_key, attempt) DO NOTHING. Same tx as the usage event. */
export async function recordModelCall(tx: Tx, entry: LedgerEntry): Promise<void> {
  void tx;
  void entry;
  throw new Error("not implemented");
}

export async function weekSpentMicros(tx: Tx, userId: UserId, week: Week): Promise<number> {
  void tx;
  void userId;
  void week;
  throw new Error("not implemented");
}
