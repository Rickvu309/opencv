/**
 * Coach operations on a Paper, as zod contracts. Each becomes ONE registry command (paper.replaceText ...) with a
 * generated tool named by `alias`, so "tools are generated from the registry" holds for Paper too.
 *
 * Representation of each op as a suggestion (the plan only defines insertion/deletion marks, L227):
 *   replace_text     deletion mark over removed words + insertion mark over new words
 *   insert_block     node attr  suggest:{kind:"insert", changeId, runId}   (marks cannot wrap a node boundary)
 *   delete_block     node attr  suggest:{kind:"delete", ...}  + deletion marks over its text
 *   move_block       node attr  suggest:{kind:"move-from"|"move-to", ...} on the source ghost and the target
 *   set_entry_field  deletion + insertion marks on the entry's title/date text
 * Library gap: prosemirror-suggest-changes 0.1.8 only owns marks + blockBoundary; node-level kinds are ours. D-14.
 */
import { z } from "zod";
import { BlockId, PaperId } from "../core/ids";
import type { Refusal } from "../core/command";

export const BlockJson = z.object({ type: z.enum(["paragraph", "list", "entry"]), text: z.string().max(4_000) });
export type BlockJson = z.infer<typeof BlockJson>;

/** `expect` is compared to the block's text in the KEPT projection. A block holding a pending suggestion refuses with detail.pending. */
export const ReplaceTextInput = z.object({ paperId: PaperId, blockId: BlockId, expect: z.string(), replace: z.string().max(4_000) });
export const InsertBlockInput = z.object({ paperId: PaperId, afterId: BlockId, node: BlockJson });
export const DeleteBlockInput = z.object({ paperId: PaperId, blockId: BlockId, expect: z.string() });
export const MoveBlockInput = z.object({ paperId: PaperId, blockId: BlockId, afterId: BlockId });
export const SetEntryFieldInput = z.object({ paperId: PaperId, entryId: BlockId, field: z.enum(["title", "date"]), expect: z.string(), value: z.string().max(200) });

export type OpName = "replace_text" | "insert_block" | "delete_block" | "move_block" | "set_entry_field";

export const outOfDate = (current: string): Refusal => ({ code: "out_of_date", message: "The block changed. Read it again.", detail: { current } });
export const noSuchBlock: Refusal = { code: "not_found", message: "No such block." };
