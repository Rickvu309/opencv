/**
 * THE pipeline. One function, ten steps, every kind of command. Everything else in `server/` is IO adapters it calls.
 *
 *   1  parse      zod(def.input) at the boundary; Refusal invalid. Strip nothing, trust nothing before this.
 *   2  authorise  actor from session|run|system; verdictFor(def, input) for Coach (confirm -> create Proposal, STOP).
 *                 Actor-aware rule the per-command policy cannot express: a Coach actor may receipt.undo only receipts of its OWN run.
 *   3  idempotent look up (user, commandId): same hash -> return stored Outcome (replayed:true); different hash -> 422.
 *                 Stream kind: natural key instead (step log unique index). Query kind: skipped.
 *   4  begin      one transaction.
 *   5  lock       bump counters first (serialises the board domain per user), then Lock[] in a fixed order (table, id) to avoid deadlocks.
 *   6  load+facts rows -> state; def.prepare() facts (e.g. PaperAuthority.ensureSnapshot) resolved here, not inside apply.
 *   7  apply      pure. Refusal -> rollback, return it. `expect` mismatch -> out_of_date before apply.
 *   8  write      Write[] -> rows. DocWrite -> PaperAuthority.commit (same tx, same paper lock) which returns the version range.
 *   9  receipt    effectsOf(writes) minus volatile minus no-ops; insert receipt (command_id unique) with boardVersion.
 *   10 commit     then post-commit hooks: SSE fan-out, pg-boss enqueue (same tx via pg-boss), BroadcastChannel is client side.
 */
import type { Actor, AnyCommand, Effect, Refusal, Write } from "../core/command";
import type { CommandId, Json, UserId } from "../core/ids";
import type { Probe } from "../core/undo";
import type { CommandName, Dispatcher } from "../registry";

export interface Tx extends Probe {
  findReceipt(user: UserId, id: CommandId): Promise<{ readonly requestHash: string; readonly outcome: Json } | null>;
  bump(user: UserId, domain: "board"): Promise<{ readonly prev: number; readonly next: number }>;
  insertReceipt(r: { readonly user: UserId; readonly commandId: CommandId; readonly requestHash: string; readonly command: string; readonly actor: Actor; readonly effects: readonly Effect[]; readonly outcome: Json; readonly boardVersion: number | null }): Promise<string>;
}
export interface Db { transaction<T>(f: (tx: Tx) => Promise<T>): Promise<T> }

export interface DispatchDeps { readonly db: Db; readonly authority: import("../paper/authority").PaperAuthority }

export function makeDispatcher(_deps: DispatchDeps, _user: UserId): Dispatcher {
  throw new Error("not implemented");
}

/**
 * Pure. Diff writes against the pre-image the lock step loaded.
 * Skips: volatile columns (I3), writes equal to the current value (a replayed absolute move records nothing).
 * DocWrites become DocEffects in step 8, because only the authority knows the version range.
 */
export function effectsOf(
  writes: readonly Write[],
  current: (row: { readonly table: string; readonly id: string }, field: string) => Json,
  volatile: ReadonlySet<string>,
): readonly Effect[] {
  const out: Effect[] = [];
  for (const w of writes) {
    if (w.kind === "field") {
      if (volatile.has(w.field)) continue;
      const before = current(w.row, w.field);
      if (JSON.stringify(before) === JSON.stringify(w.value)) continue;
      out.push({ kind: "field", row: w.row, field: w.field, before, after: w.value });
    } else if (w.kind === "create") {
      out.push({ kind: "create", row: w.row, undo: w.undo, createdAtVersion: 1 });
    }
  }
  return out;
}

const STATUS: Readonly<Record<Refusal["code"], 400 | 403 | 404 | 409 | 422 | 429 | 402>> = {
  invalid: 400, not_found: 404, forbidden: 404 /* never reveal another user's row exists */, duplicate: 409,
  out_of_date: 409, changed_since: 409, already_resolved: 409, capped: 402, unresolved_suggestions: 409, rate_limited: 429,
};
export const statusOf = (r: Refusal): number => STATUS[r.code];
export type { AnyCommand, CommandName };
