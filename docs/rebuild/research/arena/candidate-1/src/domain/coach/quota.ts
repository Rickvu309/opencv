import type { RunId, UserId } from "../ids.ts";
import { type Instant, type Week, type Zone, weekOf } from "../time.ts";
import type { ModelId, PlanId } from "./plans.ts";

/**
 * One row per billed model call, from the response's `usage`. Every model call the product makes
 * writes here, not only Coach runs: job capture extraction (OC-08) and CV import (G1f) too,
 * with `purpose`. Unique on (source, callKey, attempt): a re-issued call after a crash is a new
 * attempt and is billed, because Anthropic billed it.
 */
export type LedgerEntry = {
  readonly userId: UserId;
  readonly purpose: "coach" | "capture" | "import";
  readonly runId: RunId | null;
  readonly callKey: string; // runId:turn for Coach, commandId for capture
  readonly attempt: number;
  readonly model: ModelId;
  readonly usage: { readonly input: number; readonly output: number; readonly cacheRead: number; readonly cacheWrite: number };
  readonly costMicros: number;
  readonly at: Instant;
};

/**
 * The zone that defines a user's quota week. A zone change in W6.1 takes effect from the next
 * week boundary, so switching zones cannot start a fresh week early.
 */
export type QuotaZone = { readonly current: Zone; readonly previous: Zone; readonly changedAt: Instant | null };

export function quotaWeek(now: Instant, zone: QuotaZone): Week {
  // TODO: w = weekOf(now, zone.previous); if changedAt === null || changedAt < w.start -> weekOf(now, zone.current) else w
  void now;
  void zone;
  void weekOf;
  throw new Error("not implemented");
}

export type Budget =
  | { readonly kind: "open"; readonly usedPercent: number; readonly resetsAt: Instant }
  | { readonly kind: "capped"; readonly resetsAt: Instant };

/** "38% used" = floor(100 * spent / weeklyBudget). Capped at >= 100. Pure. */
export function budget(spentMicros: number, plan: PlanId, week: Week): Budget {
  void spentMicros;
  void plan;
  void week;
  throw new Error("not implemented");
}

/**
 * Between model calls the loop asks this. A run that started under budget may finish, but stops
 * with `capped` once its own cost passes the plan's maxRunMicros or the week passes 100% + one
 * run's ceiling. Without this bound, "a running run finishes" is unbounded spend.
 */
export function mayContinue(runCostMicros: number, weekSpentMicros: number, plan: PlanId): boolean {
  void runCostMicros;
  void weekSpentMicros;
  void plan;
  throw new Error("not implemented");
}
