import { createHash } from "node:crypto"
import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm"
import { Hono } from "hono"
import type { Step } from "prosemirror-transform"
import { z } from "zod"
import type { Actor } from "../../domain/change/index.ts"
import {
  type CommandId,
  type ReceiptId,
  type RunId,
  type ToolUseId,
  type UserId,
  deriveCommandId,
  stableStringify,
  uuidV5,
} from "../../domain/ids.ts"
import {
  type CoachOp,
  type OpRefusal,
  applyCoachOp,
  resolveChange,
} from "../../domain/paper/ops.ts"
import { PaperId } from "../../domain/paper/ids.ts"
import { type Result, err, ok } from "../../domain/result.ts"
import { type Clock, systemClock } from "../../domain/time.ts"
import { coachProposals } from "../db/schema/coach.ts"
import { receipts } from "../db/schema/core.ts"
import { type PaperOpStatus, paperOps, papers } from "../db/schema/paper.ts"
import { type LockedTx, userRead, withUserTx } from "../db/user-tx.ts"
import type { Db } from "../db/client.ts"
import type { ApiDeps } from "../registry/http.ts"
import { dispatchInTx } from "../registry/dispatch.ts"
import { appendServerSteps, lockPaper } from "./steps.ts"

/** The person counts as typing in a block for this long after their last step there. */
export const TYPING_QUIET_MS = 1500
/** A Coach op waits at most this long for the person to stop typing in its block. */
export const TYPING_WAIT_MS = 8000

export type CoachCause = {
  readonly userId: UserId
  readonly runId: RunId
  readonly toolUseId: ToolUseId
}

export type OpWritten = {
  readonly changeId: string
  readonly paperId: string
  readonly version: number
  readonly replaced: readonly string[]
}

export type CoachOpRefusal =
  | OpRefusal
  | { readonly code: "not_found" }
  | { readonly code: "composing_hold" }
  | { readonly code: "idempotency_mismatch" }

export type HoldOptions = {
  readonly now?: () => number
  readonly wait?: (ms: number) => Promise<void>
}

/** The change id comes from the person, the run and the tool call, so a retried call is a replay. */
export function changeIdFor(cause: CoachCause): string {
  return uuidV5(`paper-change:${cause.userId}:${cause.runId}:${cause.toolUseId}`)
}

const commandIdFor = (cause: CoachCause): CommandId =>
  deriveCommandId({
    kind: "coach_tool",
    userId: cause.userId,
    runId: cause.runId,
    toolUseId: cause.toolUseId,
  })

const receiptIdFor = (userId: UserId, commandId: CommandId) =>
  uuidV5(`receipt:${userId}:${commandId}`) as ReceiptId

const hashOf = (value: unknown) =>
  createHash("sha256")
    .update(stableStringify(value as Parameters<typeof stableStringify>[0]))
    .digest("hex")

/** Steps the server writes go under a client id no tab uses, one per document version. */
const serverClient = (version: number) => `server:${version}`

function namedIds(op: CoachOp): string[] {
  switch (op.op) {
    case "replace_text":
      return [op.blockId]
    case "insert_block":
      return [op.after]
    case "delete_block":
      return [op.target]
    case "move_block":
      return [op.target, op.after]
  }
}

/**
 * Waits while the person types in a block the op names. Typing inside a block that moves loses
 * the typed character, so the op holds until the person pauses, and refuses if they never do.
 */
async function waitForTyping(
  db: Db,
  userId: UserId,
  op: CoachOp,
  hold: HoldOptions,
): Promise<"clear" | "typing" | "missing"> {
  const now = hold.now ?? Date.now
  const wait = hold.wait ?? ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const named = new Set(namedIds(op))
  const started = now()
  for (;;) {
    const [row] = await db
      .select({ typingIds: papers.typingIds, typingAt: papers.typingAt })
      .from(papers)
      .where(and(eq(papers.id, op.paperId), eq(papers.userId, userId), isNull(papers.deletedAt)))
    if (!row) return "missing"
    const recent = row.typingAt !== null && now() - row.typingAt.getTime() < TYPING_QUIET_MS
    if (!recent || !(row.typingIds ?? []).some((id) => named.has(id))) return "clear"
    if (now() - started >= TYPING_WAIT_MS) return "typing"
    await wait(250)
  }
}

/**
 * Writes one Coach op into the Paper step log as a pending change, with a receipt that holds
 * its handle, in one transaction under the person's lock. A repeated call replays its answer.
 */
export async function writeCoachOp(
  db: Db,
  cause: CoachCause,
  op: CoachOp,
  clock: Clock,
  hold: HoldOptions = {},
): Promise<Result<OpWritten, CoachOpRefusal>> {
  const paperId = PaperId.safeParse(op.paperId)
  if (!paperId.success) return err({ code: "not_found" })
  const changeId = changeIdFor(cause)
  const replay = await priorOp(db, cause.userId, changeId)
  if (replay) return ok(replay)

  const typing = await waitForTyping(db, cause.userId, op, hold)
  if (typing === "missing") return err({ code: "not_found" })
  if (typing === "typing") return err({ code: "composing_hold" })

  const commandId = commandIdFor(cause)
  const inputHash = hashOf(op)
  return withUserTx(db, cause.userId, commandId, async (tx, prior) => {
    if (prior) {
      if (prior.inputHash !== inputHash) return err({ code: "idempotency_mismatch" as const })
      return ok((prior.response as { result: OpWritten }).result)
    }
    const paper = await lockPaper(tx.db, cause.userId, op.paperId)
    if (!paper) return err({ code: "not_found" as const })
    let counter = 0
    const applied = applyCoachOp(paper.doc, op, {
      changeId,
      runId: cause.runId,
      newId: () => uuidV5(`${changeId}:block:${counter++}`),
    })
    if (!applied.ok) return applied
    const now = new Date(clock.now)
    const { tr, replaced } = applied.value
    const version = await appendServerSteps(
      tx.db,
      paper,
      tr.steps,
      tr.doc,
      serverClient(paper.docVersion),
      now,
    )
    if (replaced.length > 0) {
      await tx.db
        .update(paperOps)
        .set({ status: "replaced", resolvedAt: now })
        .where(and(eq(paperOps.userId, cause.userId), inArray(paperOps.id, [...replaced])))
    }
    await tx.db.insert(paperOps).values({
      id: changeId,
      userId: cause.userId,
      paperId: paper.id,
      runId: cause.runId,
      toolUseId: cause.toolUseId,
      op,
      status: "pending",
      docVersion: version,
      createdAt: now,
    })
    const written: OpWritten = { changeId, paperId: paper.id, version, replaced }
    const receiptId = receiptIdFor(cause.userId, commandId)
    const actor: Actor = { kind: "coach", ...cause }
    await tx.db.insert(receipts).values({
      id: receiptId,
      userId: cause.userId,
      commandId,
      command: `paper.${op.op}`,
      inputHash,
      actor,
      runId: cause.runId,
      touched: [],
      handle: { paperId: paper.id, changeId },
      undoes: null,
      response: {
        receiptId,
        result: written,
        board: { version: tx.boardVersion, prev: tx.boardVersion },
      },
      boardVersion: tx.boardVersion,
      createdAt: now,
    })
    return ok(written)
  })
}

async function priorOp(db: Db, userId: UserId, changeId: string): Promise<OpWritten | null> {
  const [row] = await db
    .select({ paperId: paperOps.paperId, version: paperOps.docVersion })
    .from(paperOps)
    .where(and(eq(paperOps.userId, userId), eq(paperOps.id, changeId)))
  return row ? { changeId, paperId: row.paperId, version: row.version, replaced: [] } : null
}

export type Resolved = {
  readonly resolved: readonly string[]
  /** Changes that were kept or undone before this request. */
  readonly alreadyResolved: readonly string[]
  readonly version: number | null
}

/**
 * Keeps or undoes pending changes on one Paper, newest first, as one batch of server steps.
 * Runs inside a transaction that already holds the person's lock.
 */
async function resolveOnPaper(
  tx: LockedTx,
  paperId: string,
  changeIds: readonly string[],
  mode: "keep" | "undo",
  now: Date,
): Promise<Result<Resolved, "not_found" | "schema">> {
  const paper = await lockPaper(tx.db, tx.userId, paperId)
  if (!paper) return err("not_found")
  const rows = await tx.db
    .select({ id: paperOps.id, status: paperOps.status, createdAt: paperOps.createdAt })
    .from(paperOps)
    .where(
      and(
        eq(paperOps.userId, tx.userId),
        eq(paperOps.paperId, paperId),
        inArray(paperOps.id, [...changeIds]),
      ),
    )
    .orderBy(desc(paperOps.createdAt))
  const resolved: string[] = []
  const alreadyResolved: string[] = changeIds.filter((id) => !rows.some((r) => r.id === id))
  const steps: Step[] = []
  let doc = paper.doc
  for (const row of rows) {
    if (row.status !== "pending") {
      alreadyResolved.push(row.id)
      continue
    }
    const done = resolveChange(doc, row.id, mode)
    if (!done.ok && done.error === "schema") return err("schema")
    if (done.ok) {
      steps.push(...done.value.steps)
      doc = done.value.doc
    }
    // A change the person typed over is gone from the text; it still closes here.
    resolved.push(row.id)
  }
  const version =
    steps.length > 0
      ? await appendServerSteps(tx.db, paper, steps, doc, serverClient(paper.docVersion), now)
      : paper.docVersion
  if (resolved.length > 0) {
    const status: PaperOpStatus = mode === "keep" ? "kept" : "undone"
    await tx.db
      .update(paperOps)
      .set({ status, resolvedAt: now })
      .where(and(eq(paperOps.userId, tx.userId), inArray(paperOps.id, resolved)))
  }
  return ok({ resolved, alreadyResolved, version })
}

export const ResolveInput = z.strictObject({
  mode: z.enum(["keep", "undo"]),
  changeIds: z.array(z.uuid()).min(1).max(200).optional(),
  runId: z.uuid().optional(),
})
export type ResolveInput = z.infer<typeof ResolveInput>

/** Keep or Undo from the editor: the named changes, or every pending change of one run, or all. */
export async function resolveChanges(
  db: Db,
  userId: UserId,
  paperId: string,
  input: ResolveInput,
  now: Date,
): Promise<Result<Resolved, "not_found" | "schema">> {
  const commandId = deriveCommandId({
    kind: "paper_resolve",
    userId,
    paperId,
    mode: input.mode,
    at: now.toISOString(),
  })
  return withUserTx(db, userId, commandId, async (tx) => {
    const ids =
      input.changeIds ??
      (
        await tx.db
          .select({ id: paperOps.id })
          .from(paperOps)
          .where(
            and(
              eq(paperOps.userId, userId),
              eq(paperOps.paperId, paperId),
              eq(paperOps.status, "pending"),
              ...(input.runId ? [eq(paperOps.runId, input.runId)] : []),
            ),
          )
      ).map((r) => r.id)
    if (ids.length === 0) {
      const [paper] = await tx.db
        .select({ id: papers.id })
        .from(papers)
        .where(and(eq(papers.id, paperId), eq(papers.userId, userId), isNull(papers.deletedAt)))
      return paper ? ok({ resolved: [], alreadyResolved: [], version: null }) : err("not_found")
    }
    return resolveOnPaper(tx, paperId, ids, input.mode, now)
  })
}

export type RunUndone = {
  readonly undone: number
  readonly alreadyResolved: number
}

class Rollback extends Error {
  readonly refusal: unknown
  constructor(refusal: unknown) {
    super("rollback")
    this.refusal = refusal
  }
}

const UNDO_RUN = "coach.undo_run"

/** A run's own writes, without the receipts of its "Undo changes". */
const runChanges = (userId: UserId, runIds: readonly string[]) =>
  and(
    eq(receipts.userId, userId),
    inArray(receipts.runId, [...runIds]),
    ne(receipts.command, UNDO_RUN),
  )

/**
 * One "Undo changes" is keyed on the run and the receipts it reverts. A retry of the same undo
 * replays; an undo after the run wrote something new is a new command.
 */
export const undoRunCommandId = (userId: UserId, runId: string, receiptIds: readonly string[]) =>
  deriveCommandId({ kind: "undo_run", userId, runId, receipts: [...receiptIds].sort().join(",") })

/** The runs whose writes so far were all reverted by one "Undo changes". */
export async function undoneRuns(
  db: Db,
  userId: UserId,
  runIds: readonly string[],
): Promise<Set<string>> {
  if (runIds.length === 0) return new Set()
  const rows = await db
    .select({ id: receipts.id, runId: receipts.runId })
    .from(receipts)
    .where(runChanges(userId, runIds))
  const byRun = Map.groupBy(rows, (r) => r.runId ?? "")
  const ids = new Map(
    [...byRun].map(([runId, rs]) => [
      undoRunCommandId(
        userId,
        runId,
        rs.map((r) => r.id),
      ) as string,
      runId,
    ]),
  )
  if (ids.size === 0) return new Set()
  const done = await db
    .select({ commandId: receipts.commandId })
    .from(receipts)
    .where(and(eq(receipts.userId, userId), inArray(receipts.commandId, [...ids.keys()])))
  return new Set(done.flatMap((r) => ids.get(r.commandId) ?? []))
}

/**
 * "Undo changes" for one run: every Paper change and every row change the run made, newest
 * first, in one transaction. A kept change is skipped. Any other refusal undoes nothing. The
 * run's waiting Proposals expire with it, so nothing joins the run after its undo.
 */
export async function undoRun(
  db: Db,
  userId: UserId,
  runId: RunId,
  clock: Clock,
): Promise<Result<RunUndone, { readonly code: string; readonly [key: string]: unknown }>> {
  const targets = await userRead(db, userId)
    .db.select({ id: receipts.id })
    .from(receipts)
    .where(runChanges(userId, [runId]))
  const commandId = undoRunCommandId(
    userId,
    runId,
    targets.map((r) => r.id),
  )
  const now = new Date(clock.now)
  try {
    return await withUserTx(db, userId, commandId, async (tx, prior) => {
      if (prior) return ok((prior.response as { result: RunUndone }).result)
      await tx.db
        .update(coachProposals)
        .set({ status: "expired" })
        .where(
          and(
            eq(coachProposals.userId, userId),
            eq(coachProposals.runId, runId),
            eq(coachProposals.status, "open"),
          ),
        )
      const rows = await tx.db
        .select({
          id: receipts.id,
          handle: receipts.handle,
          undoes: receipts.undoes,
          createdAt: receipts.createdAt,
        })
        .from(receipts)
        .where(runChanges(userId, [runId]))
        // A row write bumps the board version and a Paper change keeps it, so at one version
        // the Paper changes came after the row write.
        .orderBy(
          desc(receipts.boardVersion),
          sql`${receipts.handle} is null`,
          desc(receipts.createdAt),
          desc(receipts.id),
        )
      const ids = rows.map((r) => r.id)
      const undoneAlready = new Set(
        ids.length === 0
          ? []
          : (
              await tx.db
                .select({ undoes: receipts.undoes })
                .from(receipts)
                .where(and(eq(receipts.userId, userId), inArray(receipts.undoes, ids)))
            ).map((r) => r.undoes),
      )
      let undone = 0
      let skipped = 0
      const person: Actor = { kind: "person", userId }
      // Newest first, so a change on a Tailored copy reverts before the copy itself is retired.
      // Neighbouring changes on one Paper resolve together, as one batch of steps.
      const batch: { paperId: string; changeIds: string[] }[] = []
      const flush = async () => {
        const open = batch.pop()
        if (!open) return
        const { paperId, changeIds } = open
        const res = await resolveOnPaper(tx, paperId, changeIds, "undo", now)
        if (!res.ok) {
          if (res.error === "not_found") {
            skipped += changeIds.length
            return
          }
          throw new Rollback({ code: res.error })
        }
        undone += res.value.resolved.length
        skipped += res.value.alreadyResolved.length
      }
      for (const row of rows) {
        if (row.undoes || undoneAlready.has(row.id)) continue
        if (row.handle) {
          if (batch[0]?.paperId !== row.handle.paperId) await flush()
          const open = batch[0] ?? { paperId: row.handle.paperId, changeIds: [] }
          if (batch.length === 0) batch.push(open)
          open.changeIds.push(row.handle.changeId)
          continue
        }
        await flush()
        const res = await dispatchInTx(
          tx,
          "receipt.undo",
          {
            commandId: deriveCommandId({ kind: "undo_run_receipt", userId, receiptId: row.id }),
            input: { receiptId: row.id },
          },
          person,
          clock,
        )
        if (!res.ok) throw new Rollback(res.error)
        undone += 1
      }
      await flush()
      const result: RunUndone = { undone, alreadyResolved: skipped }
      const receiptId = receiptIdFor(userId, commandId)
      await tx.db.insert(receipts).values({
        id: receiptId,
        userId,
        commandId,
        command: UNDO_RUN,
        inputHash: hashOf({ runId }),
        actor: person,
        runId,
        touched: [],
        undoes: null,
        response: { receiptId, result, board: { version: tx.boardVersion, prev: tx.boardVersion } },
        boardVersion: tx.boardVersion,
        createdAt: now,
      })
      return ok(result)
    })
  } catch (error) {
    if (error instanceof Rollback) {
      return err(error.refusal as { readonly code: string })
    }
    throw error
  }
}

/** Pending changes on a Paper with the run each came from, for the editor's change list. */
export async function readChanges(db: Db, userId: UserId, paperId: string) {
  const rows = await userRead(db, userId)
    .db.select({
      id: paperOps.id,
      runId: paperOps.runId,
      op: paperOps.op,
      createdAt: paperOps.createdAt,
    })
    .from(paperOps)
    .where(
      and(
        eq(paperOps.userId, userId),
        eq(paperOps.paperId, paperId),
        eq(paperOps.status, "pending"),
      ),
    )
    .orderBy(paperOps.createdAt)
  return rows.map((r) => ({
    changeId: r.id,
    runId: r.runId,
    op: (r.op as CoachOp).op,
    at: r.createdAt.toISOString(),
  }))
}

export function coachOpRoutes(deps: ApiDeps): Hono {
  const api = new Hono()

  api.get("/paper/:id/changes", async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return c.json({ code: "unauthenticated" }, 401)
    const id = PaperId.safeParse(c.req.param("id"))
    if (!id.success) return c.json({ code: "not_found" }, 404)
    return c.json({ changes: await readChanges(deps.db, userId, id.data) })
  })

  api.post("/paper/:id/changes", async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return c.json({ code: "unauthenticated" }, 401)
    const id = PaperId.safeParse(c.req.param("id"))
    if (!id.success) return c.json({ code: "not_found" }, 404)
    const input = ResolveInput.safeParse(await c.req.json().catch(() => null))
    if (!input.success) return c.json({ code: "schema", message: input.error.message }, 400)
    const res = await resolveChanges(deps.db, userId, id.data, input.data, new Date())
    if (!res.ok) return c.json({ code: res.error }, res.error === "not_found" ? 404 : 422)
    return c.json(res.value)
  })

  api.post("/coach/runs/:id/undo", async (c) => {
    const userId = await deps.identify(c.req.raw)
    if (!userId) return c.json({ code: "unauthenticated" }, 401)
    const runId = z.uuid().safeParse(c.req.param("id"))
    if (!runId.success) return c.json({ code: "not_found" }, 404)
    const res = await undoRun(deps.db, userId, runId.data as RunId, systemClock())
    if (!res.ok) return c.json(res.error, res.error.code === "changed_since" ? 409 : 422)
    return c.json(res.value)
  })

  return api
}

/** What the model reads back when an op refuses, in one line it can act on. */
export function refusalText(refusal: CoachOpRefusal): string {
  switch (refusal.code) {
    case "out_of_date":
      return stableStringify({
        code: "out_of_date",
        current: refusal.current,
        hint: "The block changed. Use this current text as expect, or read the Paper again.",
      })
    case "pending_change":
      return stableStringify({
        code: "pending_change",
        hint: "This block already has a change waiting for the person to keep or undo. Leave it.",
      })
    case "composing_hold":
      return stableStringify({
        code: "composing_hold",
        hint: "The person is typing in this block. Try another block, or this one later.",
      })
    case "no_such_block":
      return stableStringify({
        code: "no_such_block",
        id: refusal.id,
        hint: "Read the Paper again for block ids.",
      })
    case "schema":
      return stableStringify({ code: "schema", message: refusal.message })
    default:
      return stableStringify({ code: refusal.code })
  }
}
