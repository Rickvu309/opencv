import type { Clock, Instant } from "../time.ts";

export type Json = null | boolean | number | string | readonly Json[] | { readonly [k: string]: Json };
/** Marks "this path did not exist" in a receipt (a created step, a removed interview round). */
export type Absent = { readonly $absent: true };
export const ABSENT: Absent = { $absent: true };

/** Every row a command can change. `version` is bumped by the repository on each save. */
export type AggregateRow = { readonly id: string; readonly version: number; readonly deletedAt: Instant | null };

/**
 * "stage", "closure.reason", "steps[st_9x2].done". Keyed collections use the entity id, never
 * an array index, so a receipt path survives reordering and concurrent appends.
 */
export type FieldPath = string & { readonly __fieldPath: true };

export type FieldChange = { readonly path: FieldPath; readonly before: Json | Absent; readonly after: Json | Absent };

export type RowChange =
  | { readonly kind: "created"; readonly after: Json }
  | { readonly kind: "updated"; readonly fields: readonly FieldChange[] };

/** One row's part of a receipt. Derived by diffing, never declared by the command. */
export type Touched = { readonly aggregate: string; readonly id: string; readonly change: RowChange };

/**
 * What the change kernel needs to know about a row type. Declared once per aggregate,
 * next to its type. The kernel diffs and undoes any aggregate through this, so a new
 * command never writes receipt or undo code.
 *
 * Method syntax on purpose: it keeps CommandSpec<..., Job, ...> assignable to the
 * registry's AnyCommand (bivariant parameters), with no `any`.
 */
export interface AggregateKind<A extends AggregateRow> {
  readonly name: string;
  /** Array fields holding `{ id }` entities, diffed per entity id. */
  readonly keyed: readonly string[];
  /** Fields excluded from receipts and from the undo comparison: version, lastActivityAt. */
  readonly bookkeeping: readonly string[];
  /** Soft delete. Undo of a create retires the row instead of hard-deleting it. */
  retire(row: A, clock: Clock): A;
  /** Structural equality on the diffable part of the row. */
  equal(a: A, b: A): boolean;
}

/** Declares an aggregate with field names checked against the row type, then erases them. */
export function defineAggregate<A extends AggregateRow>(spec: {
  readonly name: string;
  readonly keyed: readonly (keyof A & string)[];
  readonly bookkeeping: readonly (keyof A & string)[];
  retire(row: A, clock: Clock): A;
  equal(a: A, b: A): boolean;
}): AggregateKind<A> {
  return spec;
}

/**
 * before null + after row  -> created
 * before row  + after row  -> updated with field changes (empty list means "no change", returns null)
 * Invariant: writePaths(kind, before, diffRow(before, after), "forward") equals after on every non-bookkeeping path.
 */
export function diffRow<A extends AggregateRow>(kind: AggregateKind<A>, before: A | null, after: A): Touched | null {
  // TODO: walk JSON of both rows; for each key in kind.keyed, index entries by `id`
  // and emit "field[id].sub" paths; skip kind.bookkeeping; deep-compare leaves.
  void kind;
  void before;
  void after;
  throw new Error("not implemented");
}

/** Read the current value at a receipt path, or ABSENT. */
export function readPath<A extends AggregateRow>(kind: AggregateKind<A>, row: A, path: FieldPath): Json | Absent {
  void kind;
  void row;
  void path;
  throw new Error("not implemented");
}

/** Write `before` (direction "back") or `after` ("forward") for each change. Pure. */
export function writePaths<A extends AggregateRow>(
  kind: AggregateKind<A>,
  row: A,
  changes: readonly FieldChange[],
  direction: "back" | "forward",
): A {
  void kind;
  void row;
  void changes;
  void direction;
  throw new Error("not implemented");
}
