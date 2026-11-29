import { z } from "zod";
import { BlockId, type ChangeId, PaperId, type RunId, type UserId } from "../../domain/ids.ts";
import { type Decision, NewBlock, type ResolveTarget } from "../../domain/paper/index.ts";
import type { AnyTool, CoachTool } from "../coach/tools.ts";

/**
 * Paper tools. Each write tool:
 *   withUserTx(userId, { paper }) ->
 *   appendServerSteps(tx, paperId, { kind: "coach", runId, toolUseId }, head => planCoachOp(head, op, tag, ids))
 *   tag.changeId = derived from (runId, toolUseId), so a retry finds the paper_ops row and replays
 *   events: paper_change { paperId, changeId, version }; then requestVerdict(paperId, version)
 * Refusals (out_of_date with current text, no_such_block, wrong_target, schema, pending_other_run)
 * go back to the model as is_error tool results.
 */
const paperRef = { paperId: PaperId };

export const replaceText: CoachTool<{ paperId: PaperId; blockId: BlockId; expect: string; replace: string }> = {
  name: "replace_text",
  description: "Replace the text of one text block. `expect` must be the block's current text from read_paper.",
  input: z.object({ ...paperRef, blockId: BlockId, expect: z.string(), replace: z.string() }),
  execute(input, ctx) {
    void input;
    void ctx;
    throw new Error("not implemented");
  },
};

export const insertBlock: CoachTool<{ paperId: PaperId; afterId: BlockId; block: NewBlock }> = {
  name: "insert_block",
  description: "Insert a paragraph, bullet, entry or section after a block.",
  input: z.object({ ...paperRef, afterId: BlockId, block: NewBlock }),
  execute(input, ctx) {
    void input;
    void ctx;
    throw new Error("not implemented");
  },
};

/** delete_block, move_block, read_paper and check_fit follow the same pattern. */
export declare const deleteBlock: AnyTool;
export declare const moveBlock: AnyTool;
export declare const readPaper: AnyTool; // outline(kept) + pending changes; never JSON
export declare const checkFit: AnyTool; // awaitVerdict(paperId, head version, 10_000); "pending" is a valid answer

export const PAPER_TOOLS: readonly AnyTool[] = [replaceText, insertBlock, deleteBlock, moveBlock, readPaper, checkFit];

/**
 * Keep / Undo for a change or a whole run. Called by the editor's suggestion row, the run card's
 * "Undo changes" (through registry.undoRun) and the artifact card on /coach. One path, server-side,
 * whether or not the Paper is open. The open tab gets the steps like any remote steps.
 * Idempotency key: `${target}:${decision}`; resolving twice writes nothing the second time.
 */
export async function resolveSuggestions(
  userId: UserId,
  paperId: PaperId,
  target: ResolveTarget,
  decision: Decision,
): Promise<{ readonly version: number; readonly resolved: readonly ChangeId[] }> {
  void userId;
  void paperId;
  void target;
  void decision;
  throw new Error("not implemented");
}

/** Papers a run changed, from paper_ops. Used by undoRun. */
export async function papersTouchedBy(userId: UserId, runId: RunId): Promise<readonly PaperId[]> {
  void userId;
  void runId;
  throw new Error("not implemented");
}
