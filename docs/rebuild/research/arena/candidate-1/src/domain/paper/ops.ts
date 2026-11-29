import type { Node } from "prosemirror-model";
import type { Step } from "prosemirror-transform";
import { z } from "zod";
import { BlockId, type ChangeId, type IdSource, type RunId } from "../ids.ts";
import type { Result } from "../result.ts";
import { SECTION_KINDS, type SuggestionTag } from "./schema.ts";

/**
 * A new block the Coach may insert. Deliberately flat: strict tool schemas reject recursive
 * JSON Schema, and a flat shape keeps the model from writing ProseMirror JSON. The server
 * builds the nodes and assigns their ids.
 */
export const NewBlock = z.discriminatedUnion("type", [
  z.object({ type: z.literal("paragraph"), text: z.string() }),
  z.object({ type: z.literal("bullet"), text: z.string() }), // joins the list at afterId, or starts one
  z.object({ type: z.literal("entry"), title: z.string(), date: z.string(), bullets: z.array(z.string()) }),
  z.object({ type: z.literal("section"), kind: z.enum(SECTION_KINDS), title: z.string() }),
]);
export type NewBlock = z.infer<typeof NewBlock>;

/**
 * The Coach's edit vocabulary. Four ops, each with one target kind.
 * `set_entry_field` from 02-architecture is gone: entryTitle and entryDate are text blocks,
 * so replace_text covers them and there is one way to change an entry's title.
 * `expect` is compared to the block's KEPT text (suggestions applied), NFC, whitespace runs
 * collapsed. A mismatch returns out_of_date with the current kept text, and the model re-reads.
 */
export const CoachOp = z.discriminatedUnion("op", [
  z.object({ op: z.literal("replace_text"), blockId: BlockId, expect: z.string(), replace: z.string() }),
  z.object({ op: z.literal("insert_block"), afterId: BlockId, block: NewBlock }),
  z.object({ op: z.literal("delete_block"), blockId: BlockId, expect: z.string() }),
  z.object({ op: z.literal("move_block"), blockId: BlockId, afterId: BlockId }),
]);
export type CoachOp = z.infer<typeof CoachOp>;

export type OpRefusal =
  | { readonly code: "out_of_date"; readonly blockId: BlockId; readonly current: string }
  | { readonly code: "no_such_block"; readonly blockId: BlockId }
  | { readonly code: "wrong_target"; readonly blockId: BlockId; readonly accepts: "text" | "container" }
  | { readonly code: "schema"; readonly message: string } // e.g. a bullet after a sectionTitle
  | { readonly code: "pending_other_run"; readonly blockId: BlockId; readonly runId: RunId };

/** Steps that write one change as suggestions. Applied by the server at the Paper's head version. */
export type OpPlan = { readonly changeId: ChangeId; readonly steps: readonly Step[]; readonly blocks: readonly BlockId[] };

/**
 * Pure: (doc at version v, op) -> steps that express the op as suggestions tagged `tag`.
 *
 * Invariants (the G1b property test asserts each):
 * 1. Only nodes named by the op (and new nodes) change.
 * 2. revert(tag.changeId) on the result yields exactly `doc` (modulo person edits made since).
 * 3. keep(tag.changeId) yields the doc with `replace` in place of `expect`.
 * 4. At most one pending change per text block. A second op on a block already pending from the
 *    SAME run supersedes it (the old marks are reverted in the same plan, a new changeId is
 *    written). From ANOTHER run it refuses pending_other_run, so reverts never nest.
 *
 * replace_text: word-level diff of kept(expect) vs replace; removed words get a deletion mark,
 * new words are inserted with an insertion mark.
 */
export function planCoachOp(doc: Node, op: CoachOp, tag: SuggestionTag, ids: IdSource): Result<OpPlan, OpRefusal> {
  void doc;
  void op;
  void tag;
  void ids;
  throw new Error("not implemented");
}

/** NFC, NBSP folded to space, whitespace runs collapsed, trimmed. The only comparison `expect` uses. */
export function sameText(a: string, b: string): boolean {
  const norm = (s: string) => s.normalize("NFC").replace(/ /g, " ").replace(/\s+/g, " ").trim();
  return norm(a) === norm(b);
}

/**
 * read_paper's output: a compact outline of the KEPT projection, one line per addressable id,
 * "[t:b1x9...] Marketing intern, Lumière" for text blocks and "[c:...]" for containers, plus
 * the pending changes with their changeIds. Never ProseMirror JSON.
 */
export type PaperOutline = { readonly version: number; readonly text: string; readonly pending: number };
export function outline(doc: Node, version: number): PaperOutline {
  void doc;
  void version;
  throw new Error("not implemented");
}
