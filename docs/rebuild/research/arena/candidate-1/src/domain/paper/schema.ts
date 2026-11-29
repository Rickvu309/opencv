import type { Schema } from "prosemirror-model";
import { z } from "zod";
import type { BlockId, ChangeId, RunId } from "../ids.ts";

/*
 * cv     doc := header section*            letter doc := block+
 * header      := name contact photo?
 * section     := sectionTitle (entry | block)*      attrs { id, kind }
 * entry       := entryTitle entryDate block*         (entryHead dropped: title and date are text blocks)
 * block       := paragraph | list
 * list        := listItem+                          attrs { id, style, numbering }
 * listItem    := paragraph                          attrs { id, checked }
 *
 * Addressing rule, the one the Coach relies on:
 *   - TEXT blocks hold inline content and are the only targets of replace_text.
 *   - CONTAINER blocks hold blocks and are the only targets of move_block and delete_block
 *     (plus paragraph, which is both a text block and a movable block).
 *   - Every node in either table has a unique `id` attr, assigned by the block-id plugin on
 *     create, split and paste, and by the server for Coach-inserted blocks.
 * A listItem's id addresses the item; its inner paragraph's id addresses the text. read_paper
 * prints only the id that each tool accepts, so the model never sees an ambiguous pair.
 */
export const TEXT_BLOCKS = ["name", "contact", "sectionTitle", "entryTitle", "entryDate", "paragraph"] as const;
export const CONTAINER_BLOCKS = ["header", "section", "entry", "list", "listItem"] as const;
export type TextBlockType = (typeof TEXT_BLOCKS)[number];
export type ContainerBlockType = (typeof CONTAINER_BLOCKS)[number];

export const SECTION_KINDS = ["experience", "education", "skills", "projects", "activities", "custom"] as const;
export type SectionKind = (typeof SECTION_KINDS)[number];

/**
 * Design lives in the doc node's attrs, not in a `papers.design` column. Consequences:
 * - template switch and Fit to one page are DocAttrSteps in the step log, so they are one
 *   Ctrl+Z (OC-11 lane 3, OC-12 lane 6) and reach other tabs like any edit;
 * - the fit verdict is keyed by (paperId, version) alone, because version covers design too.
 */
export const Design = z.object({
  template: z.enum(["classic", "modern", "compact"]),
  font: z.string(), // FontId from the font table; validated against it at the boundary
  sizePx: z.union([z.literal(13), z.literal(14), z.literal(15), z.literal(16)]), // whole pixels only
  density: z.enum(["roomy", "normal", "compact"]),
  margins: z.enum(["wide", "normal", "narrow"]),
  page: z.literal("A4"),
});
export type Design = z.infer<typeof Design>;
export type DocAttrs = { readonly kind: "cv" | "letter"; readonly design: Design };

/** Identifies one Coach change and the run it belongs to. Carried by every suggestion. */
export type SuggestionTag = { readonly changeId: ChangeId; readonly runId: RunId };

/**
 * Inline suggestion marks: `insertion` and `deletion`, attrs SuggestionTag, both `inclusive: false`
 * so typing at a suggestion's edge is the person's text, not the Coach's. Typing strictly inside
 * an inserted run inherits the mark: it edits the suggestion, and reverting the change removes it.
 *
 * Block-level suggestions, which inline marks cannot express, are a `suggest` attr on the block:
 */
export type BlockSuggestion =
  | null
  | ({ readonly kind: "inserted" } & SuggestionTag)
  | ({ readonly kind: "deleted" } & SuggestionTag) // rendered struck; text stays until Keep
  | ({ readonly kind: "moved"; readonly fromParent: BlockId; readonly fromAfter: BlockId | null } & SuggestionTag);

/** The one schema instance, shared by the editor, the server step log, the print page and DOCX. */
export function paperSchema(): Schema {
  // TODO: build with prosemirror-model; every node in TEXT_BLOCKS and CONTAINER_BLOCKS gets
  // attrs { id: { default: null }, suggest: { default: null } }; marks per 02-architecture plus
  // insertion/deletion (from @handlewithcare/prosemirror-suggest-changes, or in-house if G1b fails).
  throw new Error("not implemented");
}
