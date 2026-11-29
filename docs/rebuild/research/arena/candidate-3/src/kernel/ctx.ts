import type { Instant, RunId, ToolUseId, UserId } from "./ids"
import type { Clock } from "./time"

export type Actor =
  | { readonly kind: "person" }
  | { readonly kind: "coach"; readonly runId: RunId; readonly toolUseId: ToolUseId }
  | { readonly kind: "system"; readonly reason: "quiet_sweep" }

export type ActorOf<K extends Actor["kind"]> = Extract<Actor, { kind: K }>

/** An open database transaction. Opaque: contexts never see the driver. */
export interface Tx { readonly __tx: true }

/**
 * The one database handle a context sees. A context may only touch its own tables through it
 * (enforced by each context owning its schema file, not by the type).
 */
export interface Db {
  transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T>
}

/**
 * What a facade is opened with. The actor is a type parameter so a facade can hand the Coach
 * a narrower object than it hands the person (see Apply.open overloads).
 */
export interface Ctx<A extends Actor = Actor> {
  readonly userId: UserId
  readonly actor: A
  readonly clock: Clock
  readonly db: Db
  /** Set when the caller already holds a transaction; ports must join it, not open another. */
  readonly tx: Tx | null
}

/** A model call or capture extraction reports its cost here. Coach implements it. */
export interface SpendPort {
  record(ctx: Ctx, entry: SpendEntry): Promise<void>
}
export interface SpendEntry {
  readonly runId: RunId | null          // null for capture outside a run
  readonly callSeq: number              // (runId or "capture:<jobId>", callSeq) is unique
  readonly model: string
  readonly inputTokens: number
  readonly cachedInputTokens: number
  readonly outputTokens: number
  readonly at: Instant
}

/**
 * Replay semantics shared by every context's own idempotency table.
 * Same key + same fingerprint: return the stored response. Same key, different fingerprint: refuse.
 */
export type Replay<T> =
  | { readonly kind: "fresh" }
  | { readonly kind: "replayed"; readonly stored: T }
  | { readonly kind: "conflict" }

export interface IdempotencyStore<T> {
  lookup(tx: Tx, key: string, fingerprint: string): Promise<Replay<T>>
  remember(tx: Tx, key: string, fingerprint: string, value: T): Promise<void>
}

/** A typed refusal: a code the UI maps to one sentence, plus that sentence. Shared by every facade. */
export interface Refusal<C extends string> {
  readonly code: C
  readonly message: string
}
