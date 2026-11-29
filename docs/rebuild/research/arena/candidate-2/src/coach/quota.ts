/**
 * The quota ledger. One row per model call, whoever asked: Coach turns AND job capture AND CV import
 * (the plan only meters "Coach cost"; capture/import spend model money unmetered: D-19).
 * Percent is derived at read time from ledger rows in the quota week; nothing stores a counter.
 */
import type { RunId, UserId } from "../core/ids";
import { quotaWeek, type Instant, type Zone } from "../core/time";
import type { ModelId, Plan } from "./plans";

export interface Usage { readonly inputTokens: number; readonly outputTokens: number; readonly cacheReadTokens: number; readonly cacheWriteTokens: number }
/** micro-dollars per million tokens. Versioned: changing prices never rewrites history. */
export interface PriceBook { readonly version: string; readonly perMTok: Readonly<Record<ModelId, { input: number; output: number; cacheRead: number; cacheWrite: number }>> }

export interface LedgerEntry {
  readonly id: string;
  readonly userId: UserId;
  readonly at: Instant;
  readonly runId: RunId | null;
  readonly purpose: "coach" | "capture" | "import";
  readonly model: ModelId;
  readonly usage: Usage;
  readonly priceBookVersion: string;
  /** Written once from usage x price book; this column, not a recomputation, is the quota's truth. */
  readonly costMicros: number;
}

export function costMicros(model: ModelId, u: Usage, book: PriceBook): number {
  const p = book.perMTok[model];
  return Math.ceil((u.inputTokens * p.input + u.outputTokens * p.output + u.cacheReadTokens * p.cacheRead + u.cacheWriteTokens * p.cacheWrite) / 1_000_000);
}

export type Admission =
  | { readonly ok: true; readonly usedMicros: number; readonly runCeilingMicros: number }
  | { readonly ok: false; readonly reason: "capped"; readonly resetsAt: Instant };

/** Called at RUN START (not at POST): a message queued behind a running run is admitted when it begins, which is when `capped` can legitimately fire. */
export function admit(entries: readonly LedgerEntry[], plan: Plan, now: Instant, zone: Zone): Admission {
  const week = quotaWeek(now, zone);
  const used = entries.filter((e) => e.at >= week.start && e.at < week.resetsAt).reduce((n, e) => n + e.costMicros, 0);
  if (used >= plan.budgetMicros) return { ok: false, reason: "capped", resetsAt: week.resetsAt };
  return { ok: true, usedMicros: used, runCeilingMicros: Math.floor(plan.budgetMicros * plan.runCeilingFraction) };
}

export const usedPercent = (usedMicros: number, plan: Plan): number => Math.min(100, Math.floor((usedMicros / plan.budgetMicros) * 100));
