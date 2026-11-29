/**
 * THE SPINE. Every write in the product is declared with `defineCommand` | `defineStream`,
 * every read the Coach may use with `defineQuery`. Contexts (apply, paper, coach, account) only
 * export maps of definitions; `src/registry.ts` is the single aggregate; `server/dispatch.ts`
 * is the single pipeline; `core/undo.ts` is the single undo.
 *
 * Invariants
 *  I1  apply() is pure and deterministic. New ids come from ctx.ids (derived from the commandId),
 *      time from ctx.today/ctx.now. A replay or the browser's optimistic run produces identical writes.
 *  I2  A command returns Writes, never Effects. The dispatcher diffs Writes against the rows it locked
 *      and records Effects (before/after) in ONE receipt table. Commands cannot forge a receipt.
 *  I3  `volatile` columns (version, last_activity_at, board_version) are never recorded as effects.
 *      Otherwise "undo the move after a note was added" would always refuse (see rationale D-04).
 *  I4  commandId is not part of `input`. Tool schemas are generated from `input`, so the model never sees it.
 */
import type { z } from "zod";
import type { ChangeId, CommandId, Json, PaperId, ReceiptId, RunId } from "./ids";
import type { Instant, LocalDate, Zone } from "./time";

// ---------- who ----------
export type SystemReason = "quiet-sweep" | "account-delete" | "undo-cascade";
export type Actor =
  | { readonly kind: "person" }
  | { readonly kind: "coach"; readonly runId: RunId; readonly toolUseId: string }
  | { readonly kind: "system"; readonly why: SystemReason };

// ---------- where ----------
export type TableName =
  | "jobs" | "job_steps" | "job_interviews" | "papers" | "favorites"
  | "user_prefs" | "waitlist" | "chats";
export interface RowRef { readonly table: TableName; readonly id: string }
export type Lock = RowRef | { readonly scan: "board" };
export interface RowVersion { readonly row: RowRef; readonly version: number }

/** Counters a client uses to reject stale snapshots. One per user per domain, bumped in the same tx as the write. */
export type VersionDomain = "board";

// ---------- what a command RETURNS ----------
export type FieldWrite = { readonly kind: "field"; readonly row: RowRef; readonly field: string; readonly value: Json };
export type CreateWrite = {
  readonly kind: "create"; readonly row: RowRef; readonly columns: Readonly<Record<string, Json>>;
  /** "tombstone": receipt.undo may soft-delete it while untouched. This is the only delete the Coach can cause. */
  readonly undo: "tombstone" | "none";
};
export type TombstoneWrite = { readonly kind: "tombstone"; readonly row: RowRef };
/**
 * A write into a Paper's document. Core is blind to its payload (the paper context owns the
 * schema and parses `payload` at its own edge). This opaque seam is the price of one Write union. See rationale S-2.
 */
export type DocWrite = {
  readonly kind: "doc"; readonly paperId: PaperId;
  readonly act: "suggest" | "revert" | "keep" | "resuggest";
  readonly changeId: ChangeId; readonly payload: Json;
};
export type Write = FieldWrite | CreateWrite | TombstoneWrite | DocWrite;

export type RefusalCode =
  | "invalid" | "not_found" | "forbidden" | "duplicate" | "out_of_date"
  | "changed_since" | "already_resolved" | "capped" | "unresolved_suggestions" | "rate_limited";
export interface Refusal { readonly code: RefusalCode; readonly message: string; readonly detail?: Json }

export type Applied<R> =
  | { readonly ok: true; readonly result: R; readonly writes: readonly Write[] }
  | { readonly ok: false; readonly refusal: Refusal };

// ---------- what the dispatcher RECORDS ----------
export type FieldEffect = { readonly kind: "field"; readonly row: RowRef; readonly field: string; readonly before: Json; readonly after: Json };
export type CreateEffect = { readonly kind: "create"; readonly row: RowRef; readonly undo: "tombstone" | "none"; readonly createdAtVersion: number };
export type DocEffect = {
  readonly kind: "doc"; readonly paperId: PaperId; readonly changeId: ChangeId;
  readonly fromVersion: number; readonly toVersion: number;
  /** Enough to re-run the suggestion (redo = undo of undo). Opaque to core. */
  readonly replay: Json;
};
export type Effect = FieldEffect | CreateEffect | DocEffect;

export interface Receipt {
  readonly id: ReceiptId;
  readonly commandId: CommandId;
  readonly command: string;
  readonly actor: Actor;
  readonly at: Instant;
  readonly effects: readonly Effect[];
  /** Set when this receipt IS an undo; points at the one it reverted. Redo = undo of this. */
  readonly undoes: ReceiptId | null;
  /** live: undoable. undone: reverted. kept: a doc suggestion the person accepted (no longer revertable). */
  readonly state: "live" | "undone" | "kept";
  /** Drives the "N quiet jobs moved" banner: unseen system receipts. */
  readonly seenAt: Instant | null;
  readonly boardVersion: number | null;
}

// ---------- policy ----------
export type CoachVerdict = "auto" | "confirm" | "never";
export type CoachExposure<I> =
  | "never"
  | {
      /** Depends on input only; state-dependent staleness is handled by `expect` at approval, not here. */
      readonly policy: CoachVerdict | ((input: I) => CoachVerdict);
      /** The tool description the model reads. Required whenever the command is exposed. */
      readonly describe: string;
      /** Tool name. Default: command name with "." replaced by "_". */
      readonly alias?: string;
    };

// ---------- ctx handed to pure code ----------
export interface IdSource { next(): string }
export interface ApplyCtx {
  readonly actor: Actor;
  readonly now: Instant;
  readonly zone: Zone;
  readonly today: LocalDate;
  readonly ids: IdSource;
}

export interface Base<N extends string, I> {
  readonly name: N;
  readonly input: z.ZodType<I>;
  readonly coach: CoachExposure<I>;
}

// ---------- the three kinds ----------
/** journal: one receipt row, field/doc/create effects, undoable. */
export interface RecordCommand<N extends string, I, R, S> extends Base<N, I> {
  readonly kind: "record";
  readonly bumps: readonly VersionDomain[];
  /**
   * Existing rows to lock FOR UPDATE and load into `state`. Creates need no lock.
   * `{ scan: "board" }` loads the person's live jobs; it is safe without row locks because any command
   * with bumps:["board"] already serialises on the per-user board counter row.
   */
  readonly lock: (input: I) => readonly Lock[];
  /** Server-only async facts the pure apply may not fetch (e.g. ensure a Paper snapshot). Omitted in the browser. */
  readonly prepare?: (input: I) => readonly FactRequest[];
  readonly apply: (state: S, input: I, ctx: ApplyCtx, facts: Facts) => Applied<R>;
  /** Columns excluded from effects (invariant I3). */
  readonly volatile?: readonly string[];
  /** "none": view-state only (seen markers); still idempotent, no receipt. */
  readonly journal?: "receipt" | "none";
}
export type FactRequest = { readonly fact: "paper.snapshot"; readonly paperId: PaperId };
export type Facts = { readonly paperSnapshots: Readonly<Record<string, string>> };

/**
 * journal: the stream's own log. High-frequency, order-sensitive, replay-safe by natural key.
 * One receipt per 300 ms of typing would be 3 rows/s/user of duplicated step JSON with no undo semantics.
 * This is the one place the single receipt table does NOT apply, on purpose. See rationale S-1.
 */
export interface StreamCommand<N extends string, I, R> extends Base<N, I> {
  readonly kind: "stream";
  readonly scope: (input: I) => string;
  readonly naturalKey: (input: I) => string;
  readonly run: (input: I, ctx: StreamCtx) => Promise<R>;
}
export interface StreamCtx { readonly actor: Actor; readonly now: Instant }

/** No journal, no idempotency, no writes. The Coach's read tools come from these. */
export interface QueryCommand<N extends string, I, R> extends Base<N, I> {
  readonly kind: "query";
  readonly run: (input: I, ctx: QueryCtx) => Promise<R>;
}
export interface QueryCtx { readonly actor: Actor; readonly now: Instant; readonly zone: Zone; readonly today: LocalDate }

/**
 * Commands whose handler IS the pipeline (receipt.undo, receipt.undoRun). The dispatcher owns the body (it needs a Probe
 * and writes receipts), so the definition carries only the contract and the Coach exposure.
 */
export interface IntrinsicCommand<N extends string, I, R> extends Base<N, I> {
  readonly kind: "intrinsic";
  readonly bumps: readonly VersionDomain[];
  readonly _result?: R;
}

/**
 * Erased form for the registry. Handler parameters are contravariant, so `never` accepts every concrete command;
 * `input` is covariant, so it is widened to ZodType<unknown>. No `any` anywhere.
 */
type Erase<T extends { input: unknown }> = Omit<T, "input"> & { readonly input: z.ZodType<unknown> };
export type AnyCommand =
  | Erase<RecordCommand<string, never, unknown, never>>
  | Erase<StreamCommand<string, never, unknown>>
  | Erase<QueryCommand<string, never, unknown>>
  | Erase<IntrinsicCommand<string, never, unknown>>;

export function defineCommand<const N extends string, I, R, S = null>(
  def: Omit<RecordCommand<N, I, R, S>, "kind">,
): RecordCommand<N, I, R, S> {
  return { kind: "record", ...def };
}
export function defineStream<const N extends string, I, R>(def: Omit<StreamCommand<N, I, R>, "kind">): StreamCommand<N, I, R> {
  return { kind: "stream", ...def };
}
export function defineQuery<const N extends string, I, R>(def: Omit<QueryCommand<N, I, R>, "kind">): QueryCommand<N, I, R> {
  return { kind: "query", ...def };
}

export function defineIntrinsic<const N extends string, I, R>(def: Omit<IntrinsicCommand<N, I, R>, "kind">): IntrinsicCommand<N, I, R> {
  return { kind: "intrinsic", ...def };
}

/** Turns [cmdA, cmdB] into { [cmdA.name]: cmdA, [cmdB.name]: cmdB } with literal keys, so CommandName is derived, not listed. */
export type ByName<T extends readonly AnyCommand[]> = { readonly [C in T[number] as C["name"]]: C };
export function commandMap<const T extends readonly AnyCommand[]>(...defs: T): ByName<T> {
  return Object.fromEntries(defs.map((d) => [d.name, d])) as ByName<T>;
}

export const noState = null;
export type { Json };
