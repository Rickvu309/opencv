import type { Actor } from "../../../domain/change/index.ts"
import { type CommandId, type ReceiptId, idSourceFor } from "../../../domain/ids.ts"
import { type JobAddInput, addedJobs } from "../../../domain/apply/commands/job-add.ts"
import type { Board, BoardCard } from "../../../domain/apply/job.ts"
import { type StageEntry, moveCard } from "../../../domain/apply/reduce.ts"
import {
  type BoardSync,
  appliedAck,
  appliedSnapshot,
  decideAck,
  decideSnapshot,
  startSync,
} from "../../../domain/apply/snapshot.ts"
import { STAGE } from "../../../domain/apply/stages.ts"
import type { CommandName } from "../../../domain/registry.ts"
import type { Clock, LocalDate } from "../../../domain/time.ts"

/** A board command waiting for its acknowledgement, in the order it was sent. */
export type BoardOp =
  | {
      readonly kind: "move"
      readonly commandId: CommandId
      readonly jobId: string
      readonly entry: StageEntry
    }
  | { readonly kind: "add"; readonly commandId: CommandId; readonly input: JobAddInput }
  | { readonly kind: "delete"; readonly commandId: CommandId; readonly jobId: string }
  | { readonly kind: "undo"; readonly commandId: CommandId; readonly receiptId: ReceiptId }
  | {
      readonly kind: "edit"
      readonly commandId: CommandId
      readonly name: CommandName
      readonly input: { readonly jobId: string; readonly [field: string]: unknown }
      /** What the edit changes on the job's card, worked out by the job page. */
      readonly card: Partial<BoardCard>
    }

/**
 * The browser's board. `confirmed` is the last board the server stood behind; what the
 * person sees is `confirmed` with every pending command replayed on top by the same pure
 * reducer the server runs. A failed command just leaves the queue, so the card goes back.
 */
export type BoardCache = {
  readonly confirmed: Board
  readonly pending: readonly BoardOp[]
  readonly sync: BoardSync
  /** A snapshot was dropped or another writer slipped in: fetch again once the queue drains. */
  readonly refetch: boolean
}

export function startCache(board: Board): BoardCache {
  return { confirmed: board, pending: [], sync: startSync(board.version), refetch: false }
}

function runOp(board: Board, op: BoardOp, clock: Clock, actor: Actor): Board {
  switch (op.kind) {
    case "move": {
      const ctx = { clock, ids: idSourceFor(actor.userId, op.commandId), actor }
      return withCard(board, op.jobId, (card) => {
        const moved = moveCard(card, op.entry, ctx)
        return moved.ok ? moved.value : card
      })
    }
    case "add": {
      const added = addedJobs(op.input, { clock, ids: idSourceFor(actor.userId, op.commandId) })
      if ("missingRole" in added) return board
      const fresh = added.jobs.filter((job) => !board.cards.some((c) => c.id === job.id))
      // The server numbers the jobs; until the next fetch the cards show the likely numbers.
      const last = board.cards.reduce((max, c) => Math.max(max, c.number), 0)
      const cards = fresh.map(
        (job, i): BoardCard => ({
          id: job.id,
          version: 1,
          number: last + i + 1,
          stage: job.stage,
          role: job.role,
          company: job.company,
          deadline: job.deadline,
          cvPaperId: null,
          appliedOn: null,
          followUpOn: null,
          replyBy: null,
          closedOn: null,
          closeReason: null,
          notNowSince: null,
          createdAt: job.createdAt,
          stageEnteredAt: job.stageEnteredAt,
          lastActivityAt: job.lastActivityAt,
          rounds: [],
          cv: null,
        }),
      )
      return { ...board, cards: [...board.cards, ...cards] }
    }
    case "delete":
      return { ...board, cards: board.cards.filter((c) => c.id !== op.jobId) }
    case "edit":
      return withCard(board, op.input.jobId, (card) => ({ ...card, ...op.card }))
    case "undo":
      return board
  }
}

function withCard(board: Board, id: string, fn: (card: BoardCard) => BoardCard): Board {
  return { ...board, cards: board.cards.map((c) => (c.id === id ? fn(c) : c)) }
}

/** What the board draws. */
export function shown(cache: BoardCache, clock: Clock, actor: Actor): Board {
  return cache.pending.reduce((board, op) => runOp(board, op, clock, actor), cache.confirmed)
}

export function sent(cache: BoardCache, op: BoardOp): BoardCache {
  return { ...cache, pending: [...cache.pending, op] }
}

/**
 * The server committed `op` at `version`. Its effect moves into `confirmed`, which equals the
 * server's board when `prev` is the version the client last knew. An undo's effect and an
 * added job's number are not known here, so both ask for a fetch.
 */
export function acked(
  cache: BoardCache,
  commandId: CommandId,
  ack: { readonly version: number; readonly prev: number },
  clock: Clock,
  actor: Actor,
): BoardCache {
  const op = cache.pending.find((p) => p.commandId === commandId)
  if (!op) return cache
  const gap = decideAck(cache.sync, ack).refetch === "when-idle"
  const confirmed = runOp(cache.confirmed, op, clock, actor)
  return {
    confirmed: { ...confirmed, version: Math.max(confirmed.version, ack.version) },
    pending: cache.pending.filter((p) => p !== op),
    sync: appliedAck(cache.sync, ack.version),
    refetch: cache.refetch || gap || op.kind === "undo" || op.kind === "add",
  }
}

export function failed(cache: BoardCache, commandId: CommandId): BoardCache {
  return { ...cache, pending: cache.pending.filter((p) => p.commandId !== commandId) }
}

/** A board from a refetch, a window focus or a pulse, through the snap-back rule. */
export function received(cache: BoardCache, board: Board): BoardCache {
  const decision = decideSnapshot({ ...cache.sync, pending: cache.pending.length }, board)
  if (!decision.apply) return { ...cache, refetch: true }
  return { ...cache, confirmed: board, sync: appliedSnapshot(cache.sync, board.version) }
}

/** Once the queue is empty, a wanted fetch goes out once. */
export function drain(cache: BoardCache): { readonly cache: BoardCache; readonly fetch: boolean } {
  if (cache.pending.length > 0 || !cache.refetch) return { cache, fetch: false }
  return { cache: { ...cache, refetch: false }, fetch: true }
}

/**
 * A first move to Applied waits for the W5.18 dialog. Until then the card stands in Applied
 * on top of whatever the cache shows, so a refetch never pulls it back, and Cancel drops it.
 */
export type AppliedDraft = { readonly jobId: string; readonly appliedOn: LocalDate }

export function withDraft(board: Board, draft: AppliedDraft | null): Board {
  if (!draft) return board
  return withCard(board, draft.jobId, (card) => ({
    ...card,
    stage: STAGE.applied,
    appliedOn: draft.appliedOn,
  }))
}
