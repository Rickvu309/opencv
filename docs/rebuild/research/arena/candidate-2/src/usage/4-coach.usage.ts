/**
 * USAGE 4: Coach run lifecycle, events, quota.
 *
 * README
 *   - POST chat.send (a registry command) creates the run row. A worker calls admit() then advanceRun().
 *   - advanceRun returns when the run finishes or needs the person; the worker is then released.
 *   - Everything the model does is `tools.call(runId, toolUse)`, which dispatches as the Coach actor.
 *   - The browser tails RunEvent by `seq`; Last-Event-ID == last seq seen.
 */
import { transition, admit, usedPercent, PLANS, type RunEvent, type LedgerEntry, type RunState } from "../coach";
import { DEFAULT_ZONE, Instant } from "../core/time";

export function onWorkerPickup(entries: readonly LedgerEntry[], now: Instant): RunState | null {
  const a = admit(entries, PLANS.free, now, DEFAULT_ZONE);       // at run START, so queued messages are checked when they begin
  return transition({ s: "queued" }, a.ok ? "admitted" : "capped");
}
export function onProposalShown(s: RunState): RunState | null {
  return transition(s, "needs_person", { kind: "proposal", id: "p1" }); // worker released here
}
export const pct = (used: number) => usedPercent(used, PLANS.free);

export function reduceEvents(events: readonly RunEvent[], lastSeq: number): { readonly next: readonly RunEvent[]; readonly gapless: boolean } {
  const next = events.filter((e) => e.seq > lastSeq);
  return { next, gapless: next.every((e, i) => e.seq === lastSeq + 1 + i) };
}
