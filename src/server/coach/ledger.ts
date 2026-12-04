import { and, eq, gte, sql } from "drizzle-orm"
import { z } from "zod"
import { type WeeklyUsage, limitWeek, weeklyUsage } from "../../domain/coach/limit.ts"
import { PLANS, type PlanId, planOf, priceOf, worstPriceOf } from "../../domain/coach/plans.ts"
import { CommandId, type UserId } from "../../domain/ids.ts"
import { type Instant, type Zone, compareInstants, dateFromInstant } from "../../domain/time.ts"
import { zoneOf } from "../apply/sweep.ts"
import type { Db } from "../db/client.ts"
import { user } from "../db/schema/account.ts"
import { type UsagePurpose, usageLedger } from "../db/schema/coach.ts"
import { type LimitHold, userClock } from "../db/schema/core.ts"
import { withUserTx } from "../db/user-tx.ts"
import { anchorLimitWeek, storedLimitWeek } from "./limit-week.ts"
import type { ModelUsage } from "./anthropic.ts"

export function costMicros(model: string, usage: ModelUsage): number {
  const price = priceOf(model)
  return Math.ceil(
    usage.inputTokens * price.input +
      usage.outputTokens * price.output +
      usage.cacheReadTokens * price.cacheRead +
      usage.cacheWriteTokens * price.cacheWrite,
  )
}

export type Usage = WeeklyUsage & { readonly plan: PlanId; readonly zone: Zone }

/** How long a call's hold counts if the call never settles, such as after a crash. */
const HOLD_LEASE_MS = 15 * 60_000
/** Room for the system prompt, the instruction and the schema, in bytes. */
const PROMPT_ALLOWANCE_BYTES = 16 * 1024

/**
 * The fewest output tokens that still make a useful answer: the three job fields, a short CV,
 * one short Coach reply or tool call.
 */
export const MIN_OUTPUT_TOKENS: Readonly<Record<UsagePurpose, number>> = {
  capture: 256,
  import: 4_000,
  coach: 1_024,
}

/** What a call sends and may write, so its hold can be sized before it starts. */
export type CallCost = {
  readonly model: string
  /** The text sent besides the prompt. Coach turns send "": their files and transcript are not counted. */
  readonly input: string
  readonly maxTokens: number
  /** The most this call may hold, such as what is left of a Coach run's ceiling. */
  readonly capMicros?: number
}

/**
 * The most one call can cost: every input byte as a token at the cache-write price (never below
 * the input price), plus every output token it may write, at the dearest price the model or a
 * fallback that may answer for it charges.
 */
export function worstCaseMicros(model: string, input: string, maxTokens: number): number {
  const price = worstPriceOf(model)
  const inputTokens = new TextEncoder().encode(input).length + PROMPT_ALLOWANCE_BYTES
  return Math.ceil(inputTokens * Math.max(price.input, price.cacheWrite) + maxTokens * price.output)
}

/** The most output tokens whose worst case, with the prompt, still fits in `micros`. */
function tokensWithin(model: string, input: string, micros: number): number {
  const output = worstPriceOf(model).output
  if (output === 0) return Number.POSITIVE_INFINITY
  return Math.floor((micros - worstCaseMicros(model, input, 0)) / output)
}

/** The worst-case cost of the smallest useful call: the prompt plus `MIN_OUTPUT_TOKENS`. */
export function minHoldMicros(purpose: UsagePurpose, model: string, input = ""): number {
  return worstCaseMicros(model, input, MIN_OUTPUT_TOKENS[purpose])
}

const clockColumns = { limitHolds: userClock.limitHolds }

function liveHolds(
  clock: { readonly limitHolds: Readonly<Record<string, LimitHold>> } | undefined,
  now: Instant,
): Record<string, LimitHold> {
  return Object.fromEntries(
    Object.entries(clock?.limitHolds ?? {}).filter(
      ([, hold]) => compareInstants(hold.until as Instant, now) > 0,
    ),
  )
}

async function spentSince(db: Db, userId: UserId, start: Instant): Promise<number> {
  const [spent] = await db
    .select({ total: sql<number>`coalesce(sum(${usageLedger.costMicros}), 0)::int` })
    .from(usageLedger)
    .where(and(eq(usageLedger.userId, userId), gte(usageLedger.createdAt, dateFromInstant(start))))
  return spent?.total ?? 0
}

async function planFor(db: Db, userId: UserId): Promise<PlanId> {
  const [person] = await db.select({ plan: user.plan }).from(user).where(eq(user.id, userId))
  return planOf(person?.plan)
}

/** This week's spend against the plan's Weekly limit. Every ledger purpose counts. */
export async function usageFor(db: Db, userId: UserId, now: Instant): Promise<Usage> {
  const zone = await zoneOf(db, userId)
  const week = limitWeek(now, zone, await storedLimitWeek(db, userId))
  const plan = await planFor(db, userId)
  return { ...weeklyUsage(plan, await spentSince(db, userId, week.start), week), plan, zone }
}

/**
 * What a started call may spend. `maxTokens` is always low enough that the call's worst case fits
 * `micros`. `cut` means the room left under the bound or the call's `capMicros` made the hold
 * smaller than usual, so stopping at `maxTokens` is the Weekly limit.
 */
export type Grant = {
  readonly micros: number
  readonly maxTokens: number
  readonly cut: boolean
  readonly resetsAt: Instant
}

/** A refused call. `reached` is true when spend is at the Weekly limit, not only near it. */
export type LimitReached = {
  readonly kind: "limit_reached"
  readonly resetsAt: Instant
  readonly reached: boolean
}

type Hold =
  | ({ readonly kind: "held"; readonly id: string } & Grant)
  | LimitReached
  | { readonly kind: "too_large" }

/**
 * Reserves a call's spend under the person's `user_clock` lock, with
 * `room = limit + per-run ceiling - spent - live holds`. A call holds its worst case capped at the
 * per-run ceiling, or less when the room or its own `capMicros` is smaller (a cut hold). Every call
 * then writes only the output tokens its hold pays for at its model's dearest price, so no call can
 * cost more than it holds. A call starts only while spend is under the limit and its hold still
 * pays for its smallest useful call (`minHoldMicros`). Holds never pass the room, so spend stays
 * within the limit plus one ceiling. A call too big for one per-run ceiling is `too_large`.
 */
async function hold(db: Db, userId: UserId, purpose: UsagePurpose, now: Instant, cost: CallCost) {
  return withUserTx(db, userId, CommandId.parse(crypto.randomUUID()), async (tx): Promise<Hold> => {
    const week = await anchorLimitWeek(tx, now)
    const [clock] = await tx.db
      .select(clockColumns)
      .from(userClock)
      .where(eq(userClock.userId, userId))
    const holds = liveHolds(clock, now)
    const held = Object.values(holds).reduce((sum, h) => sum + h.micros, 0)
    const plan = PLANS[await planFor(tx.db, userId)]
    const spent = await spentSince(tx.db, userId, week.start)
    if (spent >= plan.weeklyLimitMicros) {
      return { kind: "limit_reached", resetsAt: week.end, reached: true }
    }
    const room = plan.weeklyLimitMicros + plan.perRunCeilingMicros - spent - held
    const own = Math.min(
      plan.perRunCeilingMicros,
      worstCaseMicros(cost.model, cost.input, cost.maxTokens),
    )
    const micros = Math.min(own, cost.capMicros ?? Number.POSITIVE_INFINITY, room)
    const cut = micros < own
    const maxTokens = Math.min(cost.maxTokens, tokensWithin(cost.model, cost.input, micros))
    if (maxTokens < Math.min(cost.maxTokens, MIN_OUTPUT_TOKENS[purpose])) {
      return cut
        ? { kind: "limit_reached", resetsAt: week.end, reached: false }
        : { kind: "too_large" }
    }
    const id = crypto.randomUUID()
    const until = new Date(dateFromInstant(now).getTime() + HOLD_LEASE_MS).toISOString()
    await tx.db
      .update(userClock)
      .set({ limitHolds: { ...holds, [id]: { micros, until } } })
      .where(eq(userClock.userId, userId))
    return { kind: "held", id, micros, maxTokens, cut, resetsAt: week.end }
  })
}

/**
 * Ends a hold, recording the call's real spend in the same transaction when there is one. It
 * runs outside the person's write line, which refuses a burst: a hold must always end. The
 * update takes the `user_clock` row lock itself.
 */
async function settle(
  db: Db,
  userId: UserId,
  holdId: string,
  row: typeof usageLedger.$inferInsert | null,
): Promise<void> {
  await db.transaction(async (tx) => {
    if (row)
      await tx.insert(usageLedger).values(row).onConflictDoNothing({ target: usageLedger.id })
    await tx
      .update(userClock)
      .set({ limitHolds: sql`${userClock.limitHolds} - ${holdId}::text` })
      .where(eq(userClock.userId, userId))
  })
}

/** What one model call produced: the value a replay gets back, and the spend to record. */
export type ModelAnswer<T> = {
  readonly model: string
  readonly usage: ModelUsage | null
  readonly value: T
  /** The model stopped at `maxTokens`. After a cut hold that is the Weekly limit, not a failure. */
  readonly stoppedAtMaxTokens?: boolean
}

export type Metered<T> =
  | { readonly kind: "replayed"; readonly value: T }
  | {
      readonly kind: "called"
      readonly value: T
      readonly costMicros: number
      readonly grant: Grant
    }
  | LimitReached
  /** Even an empty week's per-run ceiling can't pay for this call's smallest useful answer. */
  | { readonly kind: "too_large" }

/** The stored result of a call that a cut hold stopped. A replay reports the limit again. */
const StoppedAtLimit = z.object({ limitReached: z.object({ resetsAt: z.string() }) })

/**
 * The only way to call a model. The ledger id comes from what caused the call, so:
 * a known id returns the stored value and calls nothing; otherwise the call's spend is held
 * against the Weekly limit first, then the model is called once with the hold's `maxTokens`, and
 * one row records its real spend and its value as the hold ends. A call that throws or spent
 * nothing (the model was unreachable) ends its hold and records nothing, so a retry calls again.
 * A call whose hold was cut and that stopped at its `maxTokens` records its spend and returns
 * `limit_reached`, the same as a call refused at the start.
 */
export async function meteredCall<T>(
  db: Db,
  call: {
    readonly id: string
    readonly userId: UserId
    readonly purpose: UsagePurpose
    readonly now: Instant
    readonly cost: CallCost
  },
  invoke: (grant: Grant) => Promise<ModelAnswer<T>>,
  parse: (stored: unknown) => T | null,
): Promise<Metered<T>> {
  const [prior] = await db
    .select({ result: usageLedger.result })
    .from(usageLedger)
    .where(and(eq(usageLedger.id, call.id), eq(usageLedger.userId, call.userId)))
  const stopped = prior ? StoppedAtLimit.safeParse(prior.result) : null
  if (stopped?.success) {
    const resetsAt = stopped.data.limitReached.resetsAt as Instant
    return { kind: "limit_reached", resetsAt, reached: false }
  }
  const stored = prior ? parse(prior.result) : null
  if (stored !== null) return { kind: "replayed", value: stored }

  const held = await hold(db, call.userId, call.purpose, call.now, call.cost)
  if (held.kind !== "held") return held
  const holdId = held.id
  const grant: Grant = {
    micros: held.micros,
    maxTokens: held.maxTokens,
    cut: held.cut,
    resetsAt: held.resetsAt,
  }

  let answer: ModelAnswer<T>
  try {
    answer = await invoke(grant)
  } catch (error) {
    await settle(db, call.userId, holdId, null)
    throw error
  }
  if (!answer.usage) {
    await settle(db, call.userId, holdId, null)
    return { kind: "called", value: answer.value, costMicros: 0, grant }
  }
  const cost = costMicros(answer.model, answer.usage)
  const stoppedAtLimit = grant.cut && answer.stoppedAtMaxTokens === true
  await settle(db, call.userId, holdId, {
    id: call.id,
    userId: call.userId,
    purpose: call.purpose,
    model: answer.model,
    ...answer.usage,
    costMicros: cost,
    result: stoppedAtLimit ? { limitReached: { resetsAt: grant.resetsAt } } : answer.value,
  })
  if (stoppedAtLimit) return { kind: "limit_reached", resetsAt: grant.resetsAt, reached: false }
  return { kind: "called", value: answer.value, costMicros: cost, grant }
}
