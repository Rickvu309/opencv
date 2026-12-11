import { and, asc, desc, eq, gte, inArray, isNull, lt, ne, or, sql } from "drizzle-orm"
import { z } from "zod"
import {
  type ProposalStatus,
  type RunEvent,
  type RunSignal,
  type RunStatus,
  type StepCopy,
  type StoredEvent,
  foldRun,
  isFinished,
  transition,
} from "../../domain/coach/events.ts"
import { PLANS } from "../../domain/coach/plans.ts"
import {
  type RunId,
  type ToolUseId,
  type UserId,
  stableStringify,
  uuidV5,
} from "../../domain/ids.ts"
import { toNfc } from "../../domain/text.ts"
import {
  DEFAULT_ZONE,
  type Instant,
  Zone,
  clockAt,
  compareInstants,
  dateFromInstant,
  instantFromDate,
  systemClock,
} from "../../domain/time.ts"
import type { Db } from "../db/client.ts"
import {
  type TranscriptEntry,
  coachChats,
  coachMessages,
  coachRunEvents,
  coachRuns,
  usageLedger,
} from "../db/schema/coach.ts"
import type { MessageContext } from "../db/schema/coach.ts"
import { receipts } from "../db/schema/core.ts"
import { papers } from "../db/schema/paper.ts"
import { undoneRuns } from "../paper/coach-ops.ts"
import { pulseNotify } from "../pulse.ts"
import type { CoachTurn, ModelClient } from "./anthropic.ts"
import { type FileStore, expandFiles } from "./attachments.ts"
import { withLegacyText } from "./legacy-copy.ts"
import type { RenderJobs } from "../jobs/render.ts"
import { type Metered, type Usage, meteredCall, usageFor } from "./ledger.ts"
import { proposalStatuses } from "./proposals.ts"
import { SYSTEM_PROMPT, firstMessage } from "./prompt.ts"
import { type Catalog, type ToolOutcome, toolDefinitions } from "./tools.ts"

export type CoachDeps = {
  readonly db: Db
  readonly model: ModelClient
  readonly catalog: Catalog
  readonly store: FileStore
  /** The fit verdict behind `check_fit`. */
  readonly renders?: RenderJobs
  readonly now?: () => Instant
}

type RunRow = typeof coachRuns.$inferSelect

const LEASE_MS = 30_000
const TICK_MS = 500
/** Renew the lease every 10 seconds, a third of its length. */
const LEASE_TICKS = 20
const TEXT_FLUSH_MS = 200
const MAX_TOKENS = 16_000
const MAX_TURNS = 40
const FAILED = "Coach stopped on an error. Try again."

/** Loops this replica runs, so Stop can cut a model call short at once. */
const live = new Map<string, AbortController>()

const nowOf = (deps: Pick<CoachDeps, "now">): Instant => deps.now?.() ?? systemClock().now

/** A run's id comes from the person and the message that caused it, so a retried send makes one run. */
export function runIdFor(userId: UserId, messageId: string): RunId {
  return uuidV5(`coach_run:${userId}:${messageId}`) as RunId
}

export type SendInput = {
  readonly messageId: string
  readonly text: string
  readonly fileIds: readonly string[]
  readonly context?: MessageContext
}

export type SendResult =
  | { readonly kind: "started"; readonly runId: RunId }
  | { readonly kind: "queued" }
  | { readonly kind: "limit_reached"; readonly resetsAt: Instant }
  | { readonly kind: "not_found" }

const titleOf = (text: string) => {
  const line = text.split("\n")[0]?.trim() ?? ""
  return line.length > 60 ? `${line.slice(0, 59).trimEnd()}…` : line || "New chat"
}

/**
 * Stores the message and starts its run. The Weekly limit is checked first and a person over
 * it gets no run. A message sent while another run works waits on the chat and starts when
 * that run ends. A retried send with the same message id changes nothing.
 */
export async function sendMessage(
  deps: CoachDeps,
  userId: UserId,
  chatId: string,
  input: SendInput,
): Promise<SendResult> {
  const [prior] = await deps.db
    .select({ userId: coachMessages.userId, runId: coachMessages.runId })
    .from(coachMessages)
    .where(eq(coachMessages.id, input.messageId))
  if (prior) {
    if (prior.userId !== userId) return { kind: "not_found" }
    return prior.runId ? { kind: "started", runId: prior.runId as RunId } : { kind: "queued" }
  }
  const now = nowOf(deps)
  const usage = await usageFor(deps.db, userId, now)
  if (usage.reached) return { kind: "limit_reached", resetsAt: usage.resetsAt }

  const text = toNfc(input.text.trim())
  const outcome = await deps.db.transaction(async (tx) => {
    await tx
      .insert(coachChats)
      .values({ id: chatId, userId, title: titleOf(text), paperId: input.context?.paperId ?? null })
      .onConflictDoNothing()
    const [chat] = await tx.select().from(coachChats).where(eq(coachChats.id, chatId))
    if (!chat || chat.userId !== userId) return "not_found" as const
    // A chat keeps the first Paper a message names, so it reopens beside that CV.
    const paperId = chat.paperId ?? input.context?.paperId ?? null
    await tx
      .update(coachChats)
      .set({ updatedAt: sql`now()`, paperId })
      .where(eq(coachChats.id, chatId))
    await tx
      .insert(coachMessages)
      .values({
        id: input.messageId,
        userId,
        chatId,
        text,
        fileIds: [...input.fileIds],
        context: input.context ?? null,
      })
      .onConflictDoNothing()
    return "stored" as const
  })
  if (outcome === "not_found") return { kind: "not_found" }
  const runId = await createRun(deps, userId, input.messageId, usage)
  if (!runId) return { kind: "queued" }
  void startRun(deps, runId)
  return { kind: "started", runId }
}

/**
 * Makes the run for a stored message, unless the person already has an unfinished run. The
 * unique index on unfinished runs settles two sends racing for the slot.
 */
async function createRun(
  deps: CoachDeps,
  userId: UserId,
  messageId: string,
  usage: Usage,
): Promise<RunId | null> {
  const [message] = await deps.db
    .select()
    .from(coachMessages)
    .where(and(eq(coachMessages.id, messageId), eq(coachMessages.userId, userId)))
  if (!message) return null
  if (message.runId) return message.runId as RunId
  const runId = runIdFor(userId, messageId)
  const plan = PLANS[usage.plan]
  const first = firstMessage({
    clock: clockAt(nowOf(deps), usage.zone),
    earlier: await earlierExchanges(deps.db, message.chatId, message.createdAt),
    fileIds: message.fileIds,
    text: message.text,
    paper: message.context?.paperId
      ? await openPaper(deps.db, userId, message.context.paperId, message.context.selection)
      : null,
    writing: message.context?.writing ?? null,
    jobNumbers: message.context?.jobNumbers ?? [],
  })
  try {
    await deps.db.transaction(async (tx) => {
      await tx.insert(coachRuns).values({
        id: runId,
        userId,
        chatId: message.chatId,
        messageId,
        status: "queued",
        model: plan.model,
        ceilingMicros: plan.perRunCeilingMicros,
        zone: usage.zone,
        transcript: [first],
      })
      await tx.update(coachMessages).set({ runId }).where(eq(coachMessages.id, messageId))
    })
    return runId
  } catch (error) {
    if (uniqueViolation(error)) return null
    throw error
  }
}

function uniqueViolation(error: unknown): boolean {
  for (let e: unknown = error; e; e = (e as { cause?: unknown }).cause) {
    if ((e as { code?: unknown }).code === "23505") return true
  }
  return false
}

async function earlierExchanges(db: Db, chatId: string, before: Date) {
  const rows = await db
    .select({ text: coachMessages.text, runId: coachMessages.runId })
    .from(coachMessages)
    .where(and(eq(coachMessages.chatId, chatId), lt(coachMessages.createdAt, before)))
    .orderBy(asc(coachMessages.createdAt))
  const out = []
  for (const row of rows) {
    if (!row.runId) continue
    const view = foldRun(await runEvents(db, row.runId))
    out.push({ said: row.text, reply: view.text })
  }
  return out.slice(-10)
}

export async function runEvents(db: Db, runId: string, afterSeq = -1): Promise<StoredEvent[]> {
  const rows = await db
    .select()
    .from(coachRunEvents)
    .where(and(eq(coachRunEvents.runId, runId), gte(coachRunEvents.seq, afterSeq + 1)))
    .orderBy(asc(coachRunEvents.seq))
  return rows.map((r) => ({ runId: r.runId, seq: r.seq, turn: r.turn, event: r.event }))
}

/**
 * Appends events with the next gapless `seq`s. Bumping `next_seq` locks the run row, so two
 * writers can never take the same number. The pulse leaves when the transaction commits.
 */
async function append(
  db: Db,
  run: Pick<RunRow, "id" | "userId">,
  turn: number,
  events: RunEvent[],
) {
  if (events.length === 0) return
  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(coachRuns)
      .set({ nextSeq: sql`${coachRuns.nextSeq} + ${events.length}` })
      .where(eq(coachRuns.id, run.id))
      .returning({ next: coachRuns.nextSeq })
    if (!row) return
    const first = row.next - events.length
    await tx.insert(coachRunEvents).values(
      events.map((event, i) => ({
        runId: run.id,
        seq: first + i,
        turn,
        event: withLegacyText(event),
      })),
    )
    await tx.execute(
      pulseNotify(run.userId as UserId, { kind: "run", runId: run.id, seq: row.next - 1 }),
    )
  })
}

/** Applies one signal through `transition`. A signal that does not apply changes nothing. */
async function signal(
  db: Db,
  run: Pick<RunRow, "id">,
  sig: RunSignal,
  set: Partial<typeof coachRuns.$inferInsert> = {},
): Promise<RunStatus | null> {
  const [row] = await db
    .select({ status: coachRuns.status })
    .from(coachRuns)
    .where(eq(coachRuns.id, run.id))
  if (!row) return null
  const next = transition(row.status, sig)
  if (next === row.status) return null
  const [moved] = await db
    .update(coachRuns)
    .set({
      ...set,
      status: next,
      ...(isFinished(next) ? { finishedAt: new Date(), leaseUntil: null } : {}),
    })
    .where(and(eq(coachRuns.id, run.id), eq(coachRuns.status, row.status)))
    .returning({ status: coachRuns.status })
  return moved?.status ?? null
}

/**
 * Claims a queued run, or a running one whose lease ran out, and runs it here. A run taken
 * over from a lost worker first writes `turn_reset` for the turn it was in, so the partial
 * text of that turn folds away and the turn plays again.
 */
export async function startRun(deps: CoachDeps, runId: RunId): Promise<void> {
  if (live.has(runId)) return
  const now = nowOf(deps)
  const [seen] = await deps.db.select().from(coachRuns).where(eq(coachRuns.id, runId))
  if (!seen || (seen.status !== "queued" && seen.status !== "running")) return
  if (seen.leaseUntil && compareInstants(instantFromDate(seen.leaseUntil), now) > 0) return
  const [claimed] = await deps.db
    .update(coachRuns)
    .set({
      status: transition(seen.status, "start"),
      leaseUntil: leaseFrom(now),
      startedAt: seen.startedAt ?? dateFromInstant(now),
    })
    .where(
      and(
        eq(coachRuns.id, runId),
        eq(coachRuns.status, seen.status),
        seen.leaseUntil ? eq(coachRuns.leaseUntil, seen.leaseUntil) : isNull(coachRuns.leaseUntil),
      ),
    )
    .returning()
  if (!claimed) return
  const controller = new AbortController()
  live.set(runId, controller)
  try {
    let run = claimed
    if (seen.status === "running") {
      await append(deps.db, run, run.turn, [{ t: "turn_reset", turn: run.turn }])
      run = await save(deps.db, run, { turn: run.turn + 1 })
    }
    await loop(deps, run, controller)
  } catch (error) {
    console.error(`coach run failed: ${error instanceof Error ? error.name : "unknown"}`)
    await endRun(deps, claimed, "fail", { t: "error", message: FAILED })
  } finally {
    live.delete(runId)
  }
}

const leaseFrom = (now: Instant) => new Date(Date.parse(now) + LEASE_MS)

async function save(
  db: Db,
  run: RunRow,
  set: Partial<typeof coachRuns.$inferInsert>,
): Promise<RunRow> {
  const [row] = await db.update(coachRuns).set(set).where(eq(coachRuns.id, run.id)).returning()
  return row ?? run
}

type Block = { type?: string; id?: string; tool_use_id?: string }

/** Tool calls of the last model reply that have no result yet: the tool phase is unfinished. */
function pendingToolUses(transcript: readonly TranscriptEntry[]) {
  const last = transcript.at(-1)
  if (last?.role !== "assistant") return []
  return (last.content as (Block & { name?: string; input?: unknown })[]).filter(
    (b) => b.type === "tool_use",
  )
}

async function loop(deps: CoachDeps, start: RunRow, controller: AbortController): Promise<void> {
  let run = start
  const startedAt = Date.parse(nowOf(deps))
  const worked = () => run.workedMs + Math.max(0, Date.parse(nowOf(deps)) - startedAt)
  for (let step = 0; step < MAX_TURNS; step++) {
    const [flags] = await deps.db
      .select({ cancel: coachRuns.cancelRequested })
      .from(coachRuns)
      .where(eq(coachRuns.id, run.id))
    if (flags?.cancel || controller.signal.aborted) {
      await endRun(
        deps,
        run,
        "cancel",
        { t: "done", workedMs: worked(), reason: "stopped" },
        { workedMs: worked() },
      )
      return
    }
    if (run.costMicros >= run.ceilingMicros) {
      await endRun(
        deps,
        run,
        "limit",
        { t: "done", workedMs: worked(), reason: "limit" },
        { workedMs: worked() },
      )
      return
    }

    const pending = pendingToolUses(run.transcript)
    if (pending.length > 0) {
      const phase = await toolPhase(deps, run, pending)
      if (phase.kind === "await") {
        await signal(deps.db, run, "await", { workedMs: worked(), leaseUntil: null })
        return
      }
      run = phase.run
      if (phase.final) {
        await endRun(
          deps,
          run,
          "finish",
          { t: "done", workedMs: worked(), reason: "finished" },
          { workedMs: worked() },
        )
        return
      }
      continue
    }

    const reply = await modelPhase(deps, run, controller)
    if (reply.kind === "stopped") continue
    if (reply.kind === "limit") {
      await endRun(
        deps,
        run,
        "limit",
        { t: "done", workedMs: worked(), reason: "limit" },
        { workedMs: worked() },
      )
      return
    }
    if (reply.kind === "failed") {
      await endRun(deps, run, "fail", { t: "error", message: FAILED }, { workedMs: worked() })
      return
    }
    run = reply.run
    if (reply.toolCount === 0) {
      await endRun(
        deps,
        run,
        "finish",
        { t: "done", workedMs: worked(), reason: "finished" },
        { workedMs: worked() },
      )
      return
    }
  }
  await endRun(deps, run, "fail", { t: "error", message: FAILED }, { workedMs: worked() })
}

type ModelPhase =
  | { readonly kind: "replied"; readonly run: RunRow; readonly toolCount: number }
  | { readonly kind: "stopped" }
  | { readonly kind: "limit" }
  | { readonly kind: "failed" }

/** One ledger row per turn: a resumed turn replays its stored reply instead of calling again. */
const callIdFor = (run: RunRow, turn: number) =>
  uuidV5(`coach_call:${run.userId}:${run.id}:${turn}`)

const callIdsThrough = (run: RunRow, turn: number) =>
  Array.from({ length: turn + 1 }, (_, t) => callIdFor(run, t))

const StoredTurn = z.object({
  reply: z.custom<CoachTurn>((v) => typeof v === "object" && v !== null && "ok" in v),
  events: z.array(z.custom<RunEvent>((v) => typeof v === "object" && v !== null && "t" in v)),
})
type StoredTurn = z.infer<typeof StoredTurn>

/**
 * One model call is one turn. Text streams into one stored event per 200 ms. A tick checks the
 * cancel flag, which Stop on any replica sets, and renews the lease.
 */
async function modelPhase(
  deps: CoachDeps,
  run: RunRow,
  controller: AbortController,
): Promise<ModelPhase> {
  const turn = run.turn
  let buffer = ""
  let writes = Promise.resolve()
  const emitted: RunEvent[] = []
  const queue = (events: RunEvent[]) => {
    emitted.push(...events)
    writes = writes.then(() => append(deps.db, run, turn, events))
  }
  const flush = () => {
    if (!buffer) return
    const delta = buffer
    buffer = ""
    queue([{ t: "text", delta }])
  }
  const flusher = setInterval(flush, TEXT_FLUSH_MS)
  let ticks = 0
  const ticker = setInterval(() => {
    ticks += 1
    const tick =
      ticks % LEASE_TICKS === 0
        ? deps.db
            .update(coachRuns)
            .set({ leaseUntil: leaseFrom(nowOf(deps)) })
            .where(eq(coachRuns.id, run.id))
            .returning({ cancel: coachRuns.cancelRequested })
        : deps.db
            .select({ cancel: coachRuns.cancelRequested })
            .from(coachRuns)
            .where(eq(coachRuns.id, run.id))
    void tick.then(
      ([row]) => {
        if (row?.cancel) controller.abort()
      },
      () => undefined,
    )
  }, TICK_MS)

  const [head, ...rest] = run.transcript
  const messages = head
    ? [
        {
          ...head,
          content: await expandFiles(deps.db, deps.store, run.userId as UserId, head.content),
        },
        ...rest,
      ]
    : rest
  let call: Metered<StoredTurn>
  try {
    call = await meteredCall(
      deps.db,
      {
        id: callIdFor(run, turn),
        userId: run.userId as UserId,
        purpose: "coach",
        now: nowOf(deps),
        cost: {
          model: run.model,
          input: "",
          maxTokens: MAX_TOKENS,
          capMicros: run.ceilingMicros - run.costMicros,
        },
      },
      async (grant) => {
        const reply = await deps.model.coachTurn({
          model: run.model,
          system: SYSTEM_PROMPT,
          tools: toolDefinitions(deps.catalog),
          messages,
          maxTokens: grant.maxTokens,
          signal: controller.signal,
          onText: (delta) => {
            buffer += delta
          },
          onEvent: (event) => {
            flush()
            queue([event])
          },
        })
        flush()
        await writes
        return {
          model: reply.model,
          usage: reply.usage,
          value: { reply, events: emitted },
          stoppedAtMaxTokens: !reply.ok && reply.reason === "max_tokens",
        }
      },
      (stored) => StoredTurn.safeParse(stored).data ?? null,
    )
  } finally {
    clearInterval(flusher)
    clearInterval(ticker)
  }
  if (call.kind === "limit_reached" || call.kind === "too_large") {
    // A turn its cut hold stopped keeps its streamed text and records what it spent.
    await recordCost(deps.db, run, turn)
    return { kind: "limit" }
  }
  // A turn replayed after a crash plays its stored events again; `turn_reset` dropped the first ones.
  if (call.kind === "replayed") await append(deps.db, run, turn, call.value.events)
  // A cut hold becomes the run's ceiling, so the run stops with the Weekly limit there.
  if (call.kind === "called" && call.grant.cut) {
    run = await save(deps.db, run, { ceilingMicros: run.costMicros + call.grant.micros })
  }
  const reply = call.value.reply

  if (reply.usage) run = await recordCost(deps.db, run, turn)
  if (!reply.ok) {
    if (reply.reason === "aborted") return { kind: "stopped" }
    // The hold let this turn write fewer tokens than asked, and it used them all: the run's cap.
    if (
      reply.reason === "max_tokens" &&
      call.kind === "called" &&
      call.grant.maxTokens < MAX_TOKENS
    ) {
      return { kind: "limit" }
    }
    return { kind: "failed" }
  }
  const next = await save(deps.db, run, {
    turn: turn + 1,
    transcript: [...run.transcript, { role: "assistant", content: reply.content }],
    leaseUntil: leaseFrom(nowOf(deps)),
  })
  return { kind: "replied", run: next, toolCount: reply.toolUses.length }
}

/** Brings the run's cost up to what the ledger holds for its turns so far. */
async function recordCost(db: Db, run: RunRow, turn: number): Promise<RunRow> {
  const [spent] = await db
    .select({ total: sql<number>`coalesce(sum(${usageLedger.costMicros}), 0)::int` })
    .from(usageLedger)
    .where(inArray(usageLedger.id, callIdsThrough(run, turn)))
  const total = spent?.total ?? 0
  const cost = total - run.costMicros
  if (cost <= 0) return run
  await append(db, run, turn, [{ t: "usage", costMicros: cost }])
  return save(db, run, { costMicros: total })
}

type ToolPhase =
  | { readonly kind: "continue"; readonly run: RunRow; readonly final: boolean }
  | { readonly kind: "await" }

/**
 * Runs the last reply's tool calls in their own turn. A call replayed after a crash keeps its
 * `tool_use` id, so its command id and its writes are the same as the first time.
 */
async function toolPhase(
  deps: CoachDeps,
  run: RunRow,
  uses: readonly (Block & { name?: string; input?: unknown })[],
): Promise<ToolPhase> {
  const turn = run.turn
  const zone = Zone.safeParse(run.zone)
  const clock = clockAt(nowOf(deps), zone.success ? zone.data : DEFAULT_ZONE)
  const results: unknown[] = []
  let final = uses.length > 0
  let question: Extract<ToolOutcome, { kind: "question" }> | null = null
  let questionToolUse = ""
  for (const use of uses) {
    const id = use.id ?? ""
    const tool = deps.catalog.get(use.name ?? "")
    if (!tool) {
      results.push({
        type: "tool_result",
        tool_use_id: id,
        content: "No such tool.",
        is_error: true,
      })
      final = false
      continue
    }
    const stepId = `step_${id}`
    if (!tool.quiet) {
      await append(deps.db, run, turn, [
        {
          t: "run_step",
          id: stepId,
          copy: { kind: "working", tool: tool.definition.name },
          status: "active",
          ...writing(use.input),
        },
      ])
    }
    let outcome: ToolOutcome
    try {
      outcome = await tool.run(
        {
          db: deps.db,
          model: deps.model,
          userId: run.userId as UserId,
          runId: run.id as RunId,
          toolUseId: id as ToolUseId,
          clock,
          ...(deps.renders ? { renders: deps.renders } : {}),
        },
        use.input,
      )
    } catch (error) {
      console.error(
        `coach tool ${tool.definition.name} failed: ${error instanceof Error ? error.name : "unknown"}`,
      )
      outcome = {
        kind: "result",
        content: "The tool failed. Try another way or tell the person.",
        isError: true,
      }
    }
    if (outcome.kind === "question") {
      question = outcome
      questionToolUse = id
      await append(deps.db, run, turn, [outcome.question])
      continue
    }
    if (outcome.kind === "proposal") {
      results.push({
        type: "tool_result",
        tool_use_id: id,
        content: `Proposed to the person, waiting for them to approve: ${stableStringify(outcome.copy)}`,
      })
      await append(deps.db, run, turn, [
        { t: "run_step", id: stepId, copy: outcome.copy, status: "done" },
        { t: "proposal", proposalId: outcome.proposalId, copy: outcome.copy },
      ])
      final = false
      continue
    }
    if (!outcome.final) final = false
    results.push({
      type: "tool_result",
      tool_use_id: id,
      content: outcome.content,
      ...(outcome.isError ? { is_error: true } : {}),
    })
    const copy: StepCopy = outcome.step ?? { kind: "working", tool: tool.definition.name }
    await append(deps.db, run, turn, [
      ...(tool.quiet
        ? []
        : [
            {
              t: "run_step" as const,
              id: stepId,
              copy,
              status: "done" as const,
            },
          ]),
      ...(outcome.events ?? []),
    ])
  }
  if (question) {
    await save(deps.db, run, {
      turn: turn + 1,
      awaiting: { questionId: question.question.id, toolUseId: questionToolUse, results },
    })
    return { kind: "await" }
  }
  const next = await save(deps.db, run, {
    turn: turn + 1,
    transcript: [...run.transcript, { role: "user", content: results }],
    leaseUntil: leaseFrom(nowOf(deps)),
  })
  return { kind: "continue", run: next, final }
}

/** The Paper block a Paper op names, so the editor can show the Coach writing there. */
function writing(input: unknown): { paperId?: string; blockId?: string } {
  if (!input || typeof input !== "object") return {}
  const { paperId, blockId, target, after } = input as Record<string, unknown>
  const block = [blockId, target, after].find((v) => typeof v === "string")
  return typeof paperId === "string" && typeof block === "string" ? { paperId, blockId: block } : {}
}

/** Ends a run with its last event, then starts the next message waiting for this person. */
async function endRun(
  deps: CoachDeps,
  run: Pick<RunRow, "id" | "userId" | "turn">,
  sig: Extract<RunSignal, "finish" | "fail" | "cancel" | "limit">,
  last: RunEvent,
  set: Partial<typeof coachRuns.$inferInsert> = {},
): Promise<void> {
  const moved = await signal(deps.db, run, sig, set)
  if (!moved) return
  await append(deps.db, run, run.turn, [last])
  await startNextWaiting(deps, run.userId as UserId)
}

/** The oldest message that waited behind a working run gets its own run. */
export async function startNextWaiting(deps: CoachDeps, userId: UserId): Promise<void> {
  const [waiting] = await deps.db
    .select({ id: coachMessages.id })
    .from(coachMessages)
    .where(and(eq(coachMessages.userId, userId), isNull(coachMessages.runId)))
    .orderBy(asc(coachMessages.createdAt))
    .limit(1)
  if (!waiting) return
  const usage = await usageFor(deps.db, userId, nowOf(deps))
  const runId = await createRun(deps, userId, waiting.id, usage)
  if (!runId) return
  if (usage.reached) {
    await endRun(deps, { id: runId, userId, turn: 0 }, "limit", {
      t: "done",
      workedMs: 0,
      reason: "limit",
    })
    return
  }
  void startRun(deps, runId)
}

/**
 * Stop (W4.11). A run working on this replica is cut off at once. One on another replica sees
 * the flag on its next tick. A run waiting on a Question or still queued ends here.
 */
export async function stopRun(deps: CoachDeps, userId: UserId, runId: string): Promise<boolean> {
  const [row] = await deps.db
    .update(coachRuns)
    .set({ cancelRequested: true })
    .where(and(eq(coachRuns.id, runId), eq(coachRuns.userId, userId)))
    .returning()
  if (!row) return false
  live.get(runId)?.abort()
  if (row.status === "awaiting" || (row.status === "queued" && !row.leaseUntil)) {
    await endRun(deps, row, "cancel", { t: "done", workedMs: row.workedMs, reason: "stopped" })
  }
  return true
}

/**
 * The answer to a Question (W2.9). It closes the waiting tool call and starts the run again,
 * so no worker sleeps while the person thinks.
 */
export async function answerQuestion(
  deps: CoachDeps,
  userId: UserId,
  runId: string,
  answer: { readonly questionId: string; readonly text: string; readonly optionId?: string },
): Promise<boolean> {
  const [run] = await deps.db
    .select()
    .from(coachRuns)
    .where(and(eq(coachRuns.id, runId), eq(coachRuns.userId, userId)))
  if (!run || run.status !== "awaiting" || run.awaiting?.questionId !== answer.questionId)
    return false
  const text = toNfc(answer.text.trim())
  // A job card answers with its board number too, so the model need not match the label.
  const job = answer.optionId?.match(/^job_(\d+)$/u)?.[1]
  const results = [
    ...(run.awaiting.results ?? []),
    {
      type: "tool_result",
      tool_use_id: run.awaiting.toolUseId,
      content: JSON.stringify({ answer: text, ...(job ? { jobNumber: Number(job) } : {}) }),
    },
  ]
  const [moved] = await deps.db
    .update(coachRuns)
    .set({
      status: transition(run.status, "resume"),
      awaiting: null,
      turn: run.turn + 1,
      transcript: [...run.transcript, { role: "user", content: results }],
      leaseUntil: null,
    })
    .where(and(eq(coachRuns.id, runId), eq(coachRuns.status, "awaiting")))
    .returning()
  if (!moved) return false
  await append(deps.db, moved, run.turn, [{ t: "answer", questionId: answer.questionId, text }])
  void startRun(deps, runId as RunId)
  return true
}

/**
 * Picks up runs nobody is working: running ones whose lease ran out, and queued ones a crash
 * left behind. pg-boss calls it on a schedule, and the boot calls it once.
 */
export async function recoverRuns(deps: CoachDeps): Promise<number> {
  const now = dateFromInstant(nowOf(deps))
  const stale = await deps.db
    .select({ id: coachRuns.id })
    .from(coachRuns)
    .where(
      or(
        and(eq(coachRuns.status, "running"), lt(coachRuns.leaseUntil, now)),
        and(
          eq(coachRuns.status, "queued"),
          isNull(coachRuns.leaseUntil),
          lt(coachRuns.createdAt, new Date(now.getTime() - 5_000)),
        ),
      ),
    )
  for (const { id } of stale) void startRun(deps, id as RunId)
  return stale.length
}

export type ChatItem = {
  readonly message: {
    readonly id: string
    readonly text: string
    readonly fileIds: readonly string[]
    readonly createdAt: string
  }
  readonly run: {
    readonly id: string
    readonly status: RunStatus
    readonly view: ReturnType<typeof foldRun>
    /** Each Proposal's decision, so a reloaded card shows it. */
    readonly decisions: Record<string, ProposalStatus>
    /** The run wrote a job, a Paper or a change, so "Undo changes" has something to revert. */
    readonly changed: boolean
    /** "Undo changes" already reverted everything the run wrote. */
    readonly undone: boolean
  } | null
}

export async function readChat(db: Db, userId: UserId, chatId: string) {
  const [chat] = await db
    .select()
    .from(coachChats)
    .where(and(eq(coachChats.id, chatId), eq(coachChats.userId, userId)))
  if (!chat) return null
  const messages = await db
    .select()
    .from(coachMessages)
    .where(eq(coachMessages.chatId, chatId))
    .orderBy(asc(coachMessages.createdAt))
  const runIds = messages.flatMap((m) => (m.runId ? [m.runId] : []))
  const runs = runIds.length
    ? await db
        .select({ id: coachRuns.id, status: coachRuns.status })
        .from(coachRuns)
        .where(inArray(coachRuns.id, runIds))
    : []
  const changed = new Set(
    runIds.length
      ? (
          await db
            .selectDistinct({ runId: receipts.runId })
            .from(receipts)
            .where(
              and(
                eq(receipts.userId, userId),
                inArray(receipts.runId, runIds),
                ne(receipts.command, "coach.undo_run"),
              ),
            )
        ).map((r) => r.runId)
      : [],
  )
  const undone = await undoneRuns(
    db,
    userId,
    [...changed].flatMap((id) => (id ? [id] : [])),
  )
  const items: ChatItem[] = []
  for (const m of messages) {
    const run = runs.find((r) => r.id === m.runId)
    if (!run) {
      items.push({ message: messageOf(m), run: null })
      continue
    }
    const view = foldRun(await runEvents(db, run.id))
    const decisions = await proposalStatuses(
      db,
      userId,
      view.proposals.map((p) => p.proposalId),
    )
    items.push({
      message: messageOf(m),
      run: {
        id: run.id,
        status: run.status,
        view,
        decisions,
        changed: changed.has(run.id),
        undone: undone.has(run.id),
      },
    })
  }
  return {
    chat: {
      id: chat.id,
      title: chat.title,
      paperId: chat.paperId,
      createdAt: chat.createdAt.toISOString(),
    },
    items,
  }
}

const messageOf = (m: typeof coachMessages.$inferSelect): ChatItem["message"] => ({
  id: m.id,
  text: m.text,
  fileIds: m.fileIds,
  createdAt: m.createdAt.toISOString(),
})

/** The Paper open in the editor when the message was sent, as the run's first message names it. */
async function openPaper(db: Db, userId: UserId, paperId: string, selection?: string) {
  const [paper] = await db
    .select({ id: papers.id, title: papers.title, kind: papers.kind })
    .from(papers)
    .where(and(eq(papers.id, paperId), eq(papers.userId, userId)))
  return paper ? { ...paper, ...(selection ? { selection } : {}) } : null
}

export async function listChats(db: Db, userId: UserId, paperId?: string) {
  const rows = await db
    .select({
      id: coachChats.id,
      title: coachChats.title,
      paperId: coachChats.paperId,
      updatedAt: coachChats.updatedAt,
    })
    .from(coachChats)
    .where(
      and(eq(coachChats.userId, userId), ...(paperId ? [eq(coachChats.paperId, paperId)] : [])),
    )
    .orderBy(desc(coachChats.updatedAt))
    .limit(50)
  return rows.map((r) => ({ ...r, updatedAt: r.updatedAt.toISOString() }))
}

export async function runOwner(
  db: Db,
  runId: string,
): Promise<{ userId: string; status: RunStatus } | null> {
  const [row] = await db
    .select({ userId: coachRuns.userId, status: coachRuns.status })
    .from(coachRuns)
    .where(eq(coachRuns.id, runId))
  return row ?? null
}
