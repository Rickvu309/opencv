/** Paper's contribution to the global registry. Typing is a stream; everything else is a record with receipts. */
import { z } from "zod";
import { commandMap, defineCommand, defineStream, type Applied, type ApplyCtx, type Write } from "../core/command";
import { ChangeId, PaperId } from "../core/ids";
import type { JsonOf } from "./json";
import { checkFit } from "./fit";
import { Design, type PaperState, type StepJson } from "./schema";
import {
  DeleteBlockInput, InsertBlockInput, MoveBlockInput, ReplaceTextInput, SetEntryFieldInput, noSuchBlock, outOfDate,
} from "./ops";
import type { AppendResult } from "./authority";

const paperRow = (id: PaperId) => ({ table: "papers", id } as const);

// ---------- the stream: the person typing ----------
export const paperSteps = defineStream({
  name: "paper.steps",
  input: z.object({ paperId: PaperId, clientId: z.string().min(1), baseVersion: z.number().int().nonnegative(), steps: z.array(z.looseObject({ stepType: z.string() })).max(500) }),
  coach: "never",
  scope: (i) => `paper:${i.paperId}`,
  /** Natural idempotency key. The step log's unique (paper_id, client_id, base_version) is the idempotency table for this kind. */
  naturalKey: (i) => `${i.clientId}:${i.baseVersion}:${i.steps.length}`,
  run: async (): Promise<AppendResult> => { throw new Error("not implemented: PaperAuthority.append"); },
});

// ---------- Coach-facing suggestions: records whose effect is a DocEffect ----------
/**
 * Pure precondition check against the KEPT-projection index, then one DocWrite. The authority turns it into steps
 * inside the same tx (A4). The receipt's DocEffect holds changeId + version range + replay payload.
 */
function suggest(
  state: PaperState, ctx: ApplyCtx,
  check: (idx: PaperState["index"]) => Applied<never> | null,
  payload: JsonOf<object>,
): Applied<{ readonly changeId: ChangeId; readonly version: number }> {
  const bad = check(state.index);
  if (bad) return bad;
  const changeId = ChangeId.parse(ctx.ids.next());
  const w: Write = { kind: "doc", paperId: state.head.id, act: "suggest", changeId, payload };
  // `version` is the head the suggestion was built on; the dispatcher replaces it with toVersion in the receipt and the tool result.
  return { ok: true, result: { changeId, version: state.head.version }, writes: [w] };
}

export const paperReplaceText = defineCommand({
  name: "paper.replaceText",
  input: ReplaceTextInput,
  coach: { policy: "auto", alias: "replace_text", describe: "Replace the text of one block. `expect` must equal its current text. Shown to the person as a suggestion." },
  bumps: [],
  lock: (i) => [paperRow(i.paperId)],
  apply: (s: PaperState, i, ctx) =>
    suggest(s, ctx, (idx) => {
      const b = idx.get(i.blockId);
      if (!b) return { ok: false, refusal: noSuchBlock };
      if (b.text !== i.expect || b.pending) return { ok: false, refusal: outOfDate(b.text) };
      return null;
    }, { op: "replace_text", blockId: i.blockId, expect: i.expect, replace: i.replace }),
});

export const paperInsertBlock = defineCommand({
  name: "paper.insertBlock",
  input: InsertBlockInput,
  coach: { policy: "auto", alias: "insert_block", describe: "Insert a block after another. Shown as a suggestion." },
  bumps: [],
  lock: (i) => [paperRow(i.paperId)],
  apply: (s: PaperState, i, ctx) =>
    suggest(s, ctx, (idx) => (idx.get(i.afterId) ? null : { ok: false, refusal: noSuchBlock }), { op: "insert_block", afterId: i.afterId, node: i.node }),
});

export const paperDeleteBlock = defineCommand({
  name: "paper.deleteBlock",
  input: DeleteBlockInput,
  coach: { policy: "auto", alias: "delete_block", describe: "Strike a block. It stays on the page until the person keeps the change. Nothing is deleted." },
  bumps: [],
  lock: (i) => [paperRow(i.paperId)],
  apply: (s: PaperState, i, ctx) =>
    suggest(s, ctx, (idx) => {
      const b = idx.get(i.blockId);
      return !b ? { ok: false, refusal: noSuchBlock } : b.text !== i.expect ? { ok: false, refusal: outOfDate(b.text) } : null;
    }, { op: "delete_block", blockId: i.blockId, expect: i.expect }),
});

export const paperMoveBlock = defineCommand({
  name: "paper.moveBlock",
  input: MoveBlockInput,
  coach: { policy: "auto", alias: "move_block", describe: "Move a block after another, as a suggestion." },
  bumps: [],
  lock: (i) => [paperRow(i.paperId)],
  apply: (s: PaperState, i, ctx) =>
    suggest(s, ctx, (idx) => (idx.get(i.blockId) && idx.get(i.afterId) ? null : { ok: false, refusal: noSuchBlock }), { op: "move_block", blockId: i.blockId, afterId: i.afterId }),
});

export const paperSetEntryField = defineCommand({
  name: "paper.setEntryField",
  input: SetEntryFieldInput,
  coach: { policy: "auto", alias: "set_entry_field", describe: "Change an entry's title or date text, as a suggestion." },
  bumps: [],
  lock: (i) => [paperRow(i.paperId)],
  apply: (s: PaperState, i, ctx) =>
    suggest(s, ctx, (idx) => {
      const b = idx.get(i.entryId);
      return !b ? { ok: false, refusal: noSuchBlock } : b.text !== i.expect ? { ok: false, refusal: outOfDate(b.text) } : null;
    }, { op: "set_entry_field", entryId: i.entryId, field: i.field, expect: i.expect, value: i.value }),
});

/** Keep = accept. The person's click; the Coach cannot call it. Resolves the originating receipt to state "kept", so a later Undo refuses. */
export const paperKeep = defineCommand({
  name: "paper.keep",
  input: z.object({ paperId: PaperId, changeIds: z.array(ChangeId).min(1) }),
  coach: "never",
  bumps: [],
  lock: (i) => [paperRow(i.paperId)],
  apply: (s: PaperState, i): Applied<null> => ({
    ok: true, result: null,
    writes: i.changeIds.map((changeId): Write => ({ kind: "doc", paperId: s.head.id, act: "keep", changeId, payload: null })),
  }),
});

// ---------- plain records: field effects, same receipts ----------
export const paperSetDesign = defineCommand({
  name: "paper.setDesign",
  input: z.object({ paperId: PaperId, patch: Design.partial() }),
  coach: { policy: "auto", describe: "Change a Paper's template, font, size, density or margins." },
  bumps: [],
  lock: (i) => [paperRow(i.paperId)],
  apply: (s: PaperState, i): Applied<null> => ({
    ok: true, result: null,
    writes: Object.entries(i.patch).flatMap(([k, v]): Write[] => (v === undefined ? [] : [{ kind: "field", row: paperRow(s.head.id), field: `design.${k}`, value: v }])),
  }),
});

export const paperRename = defineCommand({
  name: "paper.rename",
  input: z.object({ paperId: PaperId, title: z.string().trim().min(1).max(120) }),
  coach: "never",
  /** Job cards show the CV title, so a rename changes the board projection. */
  bumps: ["board"],
  lock: (i) => [paperRow(i.paperId)],
  apply: (s: PaperState, i): Applied<null> => ({ ok: true, result: null, writes: [{ kind: "field", row: paperRow(s.head.id), field: "title", value: i.title }] }),
});

export const paperDuplicate = defineCommand({
  name: "paper.duplicate",
  input: z.object({ paperId: PaperId, titleSuffix: z.string().max(60).optional() }),
  coach: { policy: "auto", alias: "duplicate_paper", describe: "Make a copy of a Paper to edit, leaving the original untouched." },
  bumps: [],
  lock: (i) => [paperRow(i.paperId)],
  apply: (_s: PaperState, _i, _ctx): Applied<{ readonly newPaperId: PaperId }> => {
    // TODO: CreateWrite{ papers/<ctx.ids.next()>, undo:"tombstone" } with the doc JSON and FRESH block ids (plan lane OC-10/8).
    throw new Error("not implemented");
  },
});

export const paperDelete = defineCommand({
  name: "paper.delete",
  input: z.object({ paperId: PaperId }),
  coach: "never",
  bumps: ["board"],
  lock: (i) => [paperRow(i.paperId)],
  apply: (s: PaperState): Applied<null> => ({ ok: true, result: null, writes: [{ kind: "tombstone", row: paperRow(s.head.id) }] }),
});

export const paperCommands = commandMap(
  paperSteps, paperReplaceText, paperInsertBlock, paperDeleteBlock, paperMoveBlock, paperSetEntryField,
  paperKeep, paperSetDesign, paperRename, paperDuplicate, paperDelete, checkFit,
);
export type { StepJson };
