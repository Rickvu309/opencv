/**
 * ONE undo for every receipt, whatever the effect kind. The guard is per effect kind;
 * the entry point, the refusal vocabulary and the "undo is itself a receipt" rule are shared.
 *
 *   field  guard: current value == recorded `after`        inverse: write `before`
 *   create guard: row untouched since creation (version)   inverse: tombstone (soft delete; the only delete a Coach run can cause)
 *   doc    guard: suggestion still pending                 inverse: revert marks for changeId (position-free, so unrelated edits do not block it)
 *
 * Where they differ, and why a doc effect cannot store before/after values, is rationale S-2.
 */
import type { ChangeId, PaperId } from "./ids";
import type { Effect, Receipt, RowRef, Refusal, Write } from "./command";
import type { Json } from "./ids";

export type SuggestionState = "pending" | "kept" | "reverted" | "gone";

/** The server's read access at undo time. Everything the guards need and nothing else. */
export interface Probe {
  field(row: RowRef, field: string): Promise<Json>;
  rowVersion(row: RowRef): Promise<number | null>;
  suggestion(paperId: PaperId, changeId: ChangeId): Promise<SuggestionState>;
}

export type UndoPlan =
  | { readonly ok: true; readonly writes: readonly Write[] }
  | { readonly ok: false; readonly refusal: Refusal };

const same = (a: Json, b: Json): boolean => JSON.stringify(a) === JSON.stringify(b);

async function planEffect(e: Effect, probe: Probe): Promise<UndoPlan> {
  switch (e.kind) {
    case "field": {
      const now = await probe.field(e.row, e.field);
      if (!same(now, e.after)) {
        return { ok: false, refusal: { code: "changed_since", message: "This changed since. Undo skipped.", detail: { field: e.field } } };
      }
      return { ok: true, writes: [{ kind: "field", row: e.row, field: e.field, value: e.before }] };
    }
    case "create": {
      if (e.undo === "none") return { ok: false, refusal: { code: "forbidden", message: "Cannot undo this creation." } };
      const v = await probe.rowVersion(e.row);
      if (v !== e.createdAtVersion) {
        return { ok: false, refusal: { code: "changed_since", message: "It was edited since you added it." } };
      }
      return { ok: true, writes: [{ kind: "tombstone", row: e.row }] };
    }
    case "doc": {
      const s = await probe.suggestion(e.paperId, e.changeId);
      if (s !== "pending") {
        return { ok: false, refusal: { code: "already_resolved", message: s === "kept" ? "You already kept this change." : "Already undone." } };
      }
      return { ok: true, writes: [{ kind: "doc", paperId: e.paperId, act: "revert", changeId: e.changeId, payload: null }] };
    }
  }
}

/** One receipt. All effects must pass or nothing is written. */
export async function planUndo(receipt: Receipt, probe: Probe): Promise<UndoPlan> {
  if (receipt.state !== "live") {
    return { ok: false, refusal: { code: "already_resolved", message: "Nothing to undo." } };
  }
  const writes: Write[] = [];
  for (const e of [...receipt.effects].reverse()) {
    const p = await planEffect(e, probe);
    if (!p.ok) return p;
    writes.push(...p.writes);
  }
  return { ok: true, writes };
}

/**
 * "Undo changes" on a run card: every live receipt of the run, newest first.
 * ATOMIC: if any receipt refuses, none is applied and the refusal names the receipt.
 * Mixed runs (job moved + Paper suggestion + Paper copy created) are one list, one verdict.
 */
export async function planRunUndo(
  receiptsOfRun: readonly Receipt[],
  probe: Probe,
): Promise<{ readonly ok: true; readonly plans: readonly { readonly receipt: Receipt; readonly writes: readonly Write[] }[] } | { readonly ok: false; readonly receipt: Receipt; readonly refusal: Refusal }> {
  const plans: { receipt: Receipt; writes: readonly Write[] }[] = [];
  for (const r of [...receiptsOfRun].filter((x) => x.state === "live" && x.undoes === null).reverse()) {
    // TODO: when two receipts of one run touch the same field, the later one's `before` is the earlier one's `after`;
    // probing each against *current* state would refuse the earlier. Probe against a virtual overlay of the already-planned writes.
    const p = await planUndo(r, probe);
    if (!p.ok) return { ok: false, receipt: r, refusal: p.refusal };
    plans.push({ receipt: r, writes: p.writes });
  }
  return { ok: true, plans };
}
