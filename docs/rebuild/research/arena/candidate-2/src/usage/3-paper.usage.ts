/**
 * USAGE 3: Paper. The person types over a stream; the Coach and every button go through the registry.
 *
 * README
 *   - Typing = `paper.steps` (stream). No receipt; the step log is its journal; Ctrl+Z is the editor's history.
 *   - Everything the Coach does to the document = `paper.replaceText` etc. They return a changeId and a version.
 *   - Undo/keep: `receipt.undo` (per change or per run) and `paper.keep`. The tab never edits suggestion marks itself.
 *   - Incoming steps pass `holdDecision` before they touch the DOM.
 */
import { BlockId, ChangeId, CommandId, PaperId, RunId } from "../core/ids";
import { REGISTRY, type Dispatcher } from "../registry";
import { bandOf, holdDecision, type FitBand } from "../paper";

declare const d: Dispatcher;
declare const paperId: PaperId;
declare const blockId: BlockId;
declare const runId: RunId;

// call site 1: what the Coach's replace_text tool call turns into (the tool port does exactly this)
export async function coachReplace(toolUseId: string) {
  const r = await d.run(
    "paper.replaceText",
    { paperId, blockId, expect: "Led a team of three", replace: "Led a team of 3" },
    { commandId: CommandId.parse(`${runId}:${toolUseId}`), actor: { kind: "coach", runId, toolUseId } },
  );
  if (!r.ok) return r.refusal.code === "out_of_date" ? { reread: r.refusal.detail } : { stop: r.refusal.message };
  return { changeId: r.result.changeId satisfies ChangeId, version: r.result.version, receipt: r.receiptId };
}

// call site 2: the person clicks Keep on one change, then Undo on another
export const keep = (changeId: ChangeId) => d.run("paper.keep", { paperId, changeIds: [changeId] }, { commandId: CommandId.parse(`keep-${changeId}`), actor: { kind: "person" } });

// call site 3: tab-side gate and the fit label
export const mayApply = (composing: boolean, sinceBackspaceMs: number | null) => holdDecision({ composing, sinceBackspaceMs, frameMs: 16 }).action === "apply";
export const label: FitBand = bandOf(14, 20); // { band: "over", lines: 1 }

// stream calls are in the registry too, with a different journal
export const streamKind = REGISTRY["paper.steps"].kind; // "stream"
// Boot test (runtime, not type level: `coach` widens to its union): COACH_TOOLS has no name for paper.delete, job.delete, paper.keep, chat.send.
