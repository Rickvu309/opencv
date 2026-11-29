/**
 * Browser-safe entry for Paper: ids, CoachOp, the suggestion vocabulary, fit verdict, the
 * step-log wire shapes, and the composition-hold state machine. The tab and the server import
 * the same definitions; neither imports the other's code.
 */
import { z } from "zod"
import type { Brand, BlockId, ChangeId, Instant, PaperId, RunId } from "../kernel/ids"

export type { BlockId, ChangeId, PaperId, RunId } from "../kernel/ids"

/** Authority version: number of steps ever appended. Only StepLog.append increments it. */
export type DocVersion = Brand<number, "DocVersion">
/** Opaque ProseMirror step JSON. The browser produces it, the server validates it behind the facade. */
export type StepJson = Brand<Readonly<Record<string, unknown>>, "StepJson">
export type ClientId = Brand<string, "ClientId">

// ---------------------------------------------------------------- schema ids

/**
 * Block ids: assigned by ONE plugin on create/split/paste in the tab, and by the server for
 * Coach-inserted blocks. Invariant: unique within a Paper; a split keeps the id on the first half.
 * Ids are the only thing the Coach addresses; positions are never exposed.
 */
export type PaperKind = "cv" | "letter"
export type SectionKind = "experience" | "education" | "skills" | "projects" | "activities" | "custom"

const blockId = z.string().min(1).transform((s) => s as BlockId)

// ---------------------------------------------------------------- CoachOp

/**
 * One edit the Coach may request, block-addressed. `expect` is compared with sameText() against
 * the block's KEPT projection (deletions removed, insertions included), the same text read_paper showed.
 */
export const CoachOp = z.discriminatedUnion("op", [
  z.object({ op: z.literal("replace_text"), blockId, expect: z.string(), replace: z.string() }),
  z.object({ op: z.literal("insert_block"), afterId: blockId, node: z.object({ type: z.enum(["paragraph", "list_item", "entry"]), text: z.string() }) }),
  z.object({ op: z.literal("delete_block"), blockId, expect: z.string() }),
  z.object({ op: z.literal("move_block"), blockId, afterId: blockId }),
  z.object({ op: z.literal("set_entry_field"), entryId: blockId, field: z.enum(["title", "date"]), expect: z.string(), value: z.string() }),
])
export type CoachOp = z.infer<typeof CoachOp>

export type CoachOpResult =
  | { readonly ok: true; readonly changeId: ChangeId; readonly version: DocVersion; readonly replayed: boolean }
  | { readonly ok: false; readonly reason: "out_of_date"; readonly current: string }
  | { readonly ok: false; readonly reason: "no_such_block" | "schema" | "composing_hold" }

// ---------------------------------------------------------------- suggestions

/**
 * Attributes on insertion / deletion marks. `changeId` is DERIVED (changeIdFor), never random,
 * and the plugin must be called with preventJoin so two adjacent changes never merge ids.
 * A delete_block / move_block is one change spanning two ranges (deletion + insertion).
 */
export interface SuggestionAttrs {
  readonly changeId: ChangeId
  readonly runId: RunId
}

export type SuggestionSelector =
  | { readonly by: "change"; readonly changeId: ChangeId }
  | { readonly by: "run"; readonly runId: RunId }
  | { readonly by: "all" }

export type SuggestionStatus = "pending" | "kept" | "reverted"

// ---------------------------------------------------------------- fit

/**
 * `view` is always "kept": the page the person would download if they pressed Keep on everything.
 * The server verdict is authoritative; the client hint shares the type so the meter has one shape.
 */
export interface FitVerdict {
  readonly fits: boolean
  readonly overflowPx: number
  readonly pages: number
  readonly version: DocVersion
  readonly view: "kept"
  readonly measuredBy: "client" | "server"
}

export type FitState =
  | { readonly status: "fresh"; readonly verdict: FitVerdict }
  | { readonly status: "stale"; readonly verdict: FitVerdict | null; readonly headVersion: DocVersion; readonly pending: boolean }

// ---------------------------------------------------------------- step log wire

/** `seq` makes a retried POST a replay: (clientId, seq) is unique per paper. */
export interface StepBatch {
  readonly clientId: ClientId
  readonly seq: number
  readonly baseVersion: DocVersion
  readonly steps: readonly StepJson[]
}

export type AppendOutcome =
  | { readonly ok: true; readonly version: DocVersion; readonly replayed: boolean }
  | { readonly ok: false; readonly reason: "behind"; readonly missing: readonly { version: DocVersion; clientId: ClientId; step: StepJson }[] }
  | { readonly ok: false; readonly reason: "reset"; readonly snapshotVersion: DocVersion }
  | { readonly ok: false; readonly reason: "invalid_steps" | "not_nfc" }

export type StepsSince =
  | { readonly kind: "steps"; readonly version: DocVersion; readonly steps: readonly { version: DocVersion; clientId: ClientId; step: StepJson }[] }
  | { readonly kind: "reset"; readonly version: DocVersion } // log was pruned past `since`; reload from snapshot

// ---------------------------------------------------------------- composition hold

/**
 * The tab holds ALL incoming steps (not per block: collab steps are ordered, so skipping the
 * typed block would reorder them) while composing or within BACKSPACE_WINDOW_MS of a Backspace.
 * Unikey/EVKey/OpenKey never set `composing`; the Backspace window is their only protection.
 */
export const BACKSPACE_WINDOW_MS = 100
export interface HoldState {
  readonly composing: boolean
  readonly lastBackspaceAt: number | null
  readonly queued: readonly unknown[]
}
export type HoldEvent =
  | { readonly t: "compositionstart" }
  | { readonly t: "compositionend"; readonly now: number }
  | { readonly t: "backspace"; readonly now: number }
  | { readonly t: "remote"; readonly step: unknown; readonly now: number }
  | { readonly t: "tick"; readonly now: number }
export function holdReducer(s: HoldState, e: HoldEvent): { readonly state: HoldState; readonly release: readonly unknown[] } {
  throw new Error("not implemented")
  // TODO: remote while held -> queue; release when !composing && now - lastBackspaceAt >= BACKSPACE_WINDOW_MS,
  //       in order, as one batch, with addToHistory:false. No timers inside: the caller feeds "tick".
}

export interface PaperHead {
  readonly id: PaperId
  readonly kind: PaperKind
  readonly title: string
  readonly version: DocVersion
  readonly updatedAt: Instant
}
