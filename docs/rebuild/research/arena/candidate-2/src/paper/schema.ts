/**
 * Paper data types. The ProseMirror schema itself (header/section/entry/block, marks) is specified in
 * 02-architecture L217-228 and lives in paper/pm-schema.ts (not sketched). This file is the TYPE the rest of the
 * system sees: opaque JSON for the document, typed ids for addressing, typed design for presentation.
 */
import { z } from "zod";
import type { BlockId, ChangeId, PaperId, RunId } from "../core/ids";
import type { Json } from "../core/ids";

export type DocJson = { readonly type: string; readonly attrs?: Json; readonly content?: readonly DocJson[] } & { readonly [k: string]: Json | undefined };
export type StepJson = { readonly stepType: string } & { readonly [k: string]: Json };

export const Design = z.object({
  template: z.enum(["classic", "modern", "compact"]),
  font: z.string().min(1),
  sizePt: z.union([z.literal(10), z.literal(10.5), z.literal(11), z.literal(12)]),
  density: z.enum(["roomy", "normal", "compact"]),
  margins: z.enum(["wide", "normal", "narrow"]),
});
export type Design = z.infer<typeof Design>;

/**
 * `design` lives OUTSIDE the step log (plan 02 L91: separate jsonb). So it has no collab ordering and
 * Ctrl+Z cannot undo it. We make that explicit: design changes are `paper.setDesign` records with field
 * effects, undone by receipt, never by editor history. Plan lane OC-11/3 "Template switches as one undo step" is therefore wrong. D-16.
 */
export interface PaperHead {
  readonly id: PaperId;
  readonly kind: "cv" | "letter";
  readonly title: string;
  readonly design: Design;
  /** Collab authority version: number of steps ever accepted. Monotonic. */
  readonly version: number;
  /** Id of the newest durable snapshot. Snapshots are NEVER pruned while a job's "CV you sent" references them. */
  readonly latestSnapshotVersion: number;
}

/** Block text in the KEPT projection (insertions in, deletions out): what the page and the fit check show. */
export interface BlockIndex {
  get(id: BlockId): { readonly type: string; readonly text: string; readonly pending: ChangeId | null } | null;
}
export interface PaperState { readonly head: PaperHead; readonly index: BlockIndex }

/** A suggestion's identity on the page. Every mark and every structural node attr carries one. */
export interface ChangeRef { readonly changeId: ChangeId; readonly runId: RunId }
