import { z } from "zod";
import { defineAggregate, defineCommand } from "../change/index.ts";
import { PaperId } from "../ids.ts";
import type { Clock, Instant } from "../time.ts";

/**
 * The Paper row minus its document. Title, kind, favorite and deletion are ordinary commands
 * with receipts. The document body is NOT a command aggregate: it has its own ledger, the step
 * log (server/paper/steplog.ts). The two never write each other's columns.
 */
export type PaperMeta = {
  readonly id: PaperId;
  readonly version: number;
  readonly deletedAt: Instant | null;
  readonly title: string;
  readonly kind: "cv" | "letter";
  readonly copiedFrom: PaperId | null;
};

export const paperAggregate = defineAggregate<PaperMeta>({
  name: "paper",
  keyed: [],
  bookkeeping: ["version"],
  retire: (row: PaperMeta, clock: Clock): PaperMeta => ({ ...row, deletedAt: clock.now }),
  equal(a: PaperMeta, b: PaperMeta): boolean {
    return a.title === b.title && a.kind === b.kind && a.deletedAt === b.deletedAt && a.copiedFrom === b.copiedFrom;
  },
});

export const paperCreate = defineCommand({
  name: "paper.create",
  aggregate: paperAggregate,
  input: z.object({ kind: z.enum(["cv", "letter"]), title: z.string().nullable() }),
  locate: () => [],
  coach: { tool: "never" },
  run(slice, input, ctx) {
    // TODO: id = ctx.ids.next<PaperId>(); title ?? "Untitled paper"; effect paper.initDoc
    void slice;
    void input;
    void ctx;
    throw new Error("not implemented");
  },
});

export const paperRename = defineCommand({
  name: "paper.rename",
  aggregate: paperAggregate,
  input: z.object({ paperId: PaperId, title: z.string() }),
  locate: (input) => [input.paperId],
  coach: { tool: "derive", describe: "Rename a Paper.", policy: () => "auto" },
  run(slice, input, ctx) {
    void slice;
    void input;
    void ctx;
    throw new Error("not implemented");
  },
});

/**
 * W5.15 "Tailor a copy with Coach" and the Coach's duplicate tool. Undo of this receipt retires
 * the copy: that is the kernel's undo-of-create, not a Coach delete, so "the Coach can never
 * delete a Paper" holds for tools while "Undo changes" on the run still removes the copy.
 */
export const paperDuplicate = defineCommand({
  name: "paper.duplicate",
  aggregate: paperAggregate,
  input: z.object({ paperId: PaperId, title: z.string().nullable() }),
  locate: (input) => [input.paperId],
  coach: { tool: "derive", describe: "Make a copy of a Paper to tailor, leaving the original unchanged.", policy: () => "auto" },
  run(slice, input, ctx) {
    // TODO: copy = { id: ctx.ids.next<PaperId>(), copiedFrom: source.id, ... }; effect paper.copyDoc
    void slice;
    void input;
    void ctx;
    throw new Error("not implemented");
  },
});

/** Soft delete. Bumps the board clock if any job links this Paper ("CV deleted", W5.20). */
export const paperDelete = defineCommand({
  name: "paper.delete",
  aggregate: paperAggregate,
  input: z.object({ paperId: PaperId }),
  locate: (input) => [input.paperId],
  coach: { tool: "never" },
  run(slice, input, ctx) {
    void slice;
    void input;
    void ctx;
    throw new Error("not implemented");
  },
});

export const PAPER_COMMANDS = [paperCreate, paperRename, paperDuplicate, paperDelete] as const;
