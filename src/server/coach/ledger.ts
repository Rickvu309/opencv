import { and, eq, gte, sql } from "drizzle-orm"
import { type WeeklyUsage, limitWeek, weeklyUsage } from "../../domain/coach/limit.ts"
import { PLANS, type PlanId, planOf } from "../../domain/coach/plans.ts"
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

/** US dollars per million tokens, which is also micro-dollars per token. */
type Price = {
  readonly input: number
  readonly output: number
  readonly cacheRead: number
  readonly cacheWrite: number
}

export const PRICES: Readonly<Record<string, Price>> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  // Server-side fallbacks answer a refused call on these models.
  "claude-sonnet-5": { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
  "claude-opus-4-8": { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  fake: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
}

export function costMicros(model: string, usage: ModelUsage): number {
  const price = PRICES[model] ?? PRICES[model.replace(/-\d{8}$/, "")]
  if (!price) throw new Error(`no price for model ${model}`)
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
 * The most one call can cost: every input byte as a token at the cache-write price (never below
 * the input price), plus every output token it may write.
 */
export function worstCaseMicros(model: string, input: string, maxTokens: number): number {
  return costMicros(model, {
    inputTokens: 0,
    outputTokens: maxTokens,
    cacheReadTokens: 0,
    cacheWriteTokens: new TextEncoder().encode(input).length + PROMPT_ALLOWANCE_BYTES,
  })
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

type Hold =
  | { readonly kind: "held"; readonly id: string }
  | { readonly kind: "limit_reached"; readonly resetsAt: Instant }

/**
 * Reserves a call's worst-case cost, capped at the per-run ceiling, under the person's
 * `user_clock` lock. A call starts while this week's spend is under the limit and spend plus
 * every live hold plus its own stays within the limit plus one per-run ceiling. Each call costs
 * at most its hold, so spend never passes the limit by more than one ceiling, and calls in flight
 * never refuse a person far below the limit.
 */
async function hold(
  db: Db,
  userId: UserId,
  now: Instant,
  worstCase: number | undefined,
): Promise<Hold> {
  return withUserTx(db, userId, CommandId.parse(crypto.randomUUID()), async (tx) => {
    const week = await anchorLimitWeek(tx, now)
    const [clock] = await tx.db
      .select(clockColumns)
      .from(userClock)
      .where(eq(userClock.userId, userId))
    const holds = liveHolds(clock, now)
    const held = Object.values(holds).reduce((sum, h) => sum + h.micros, 0)
    const plan = PLANS[await planFor(tx.db, userId)]
    const spent = await spentSince(tx.db, userId, week.start)
    const micros = Math.min(plan.perRunCeilingMicros, worstCase ?? Number.POSITIVE_INFINITY)
    if (
      spent >= plan.weeklyLimitMicros ||
      spent + held + micros > plan.weeklyLimitMicros + plan.perRunCeilingMicros
    ) {
      return { kind: "limit_reached", resetsAt: week.end }
    }
    const id = crypto.randomUUID()
    const until = new Date(dateFromInstant(now).getTime() + HOLD_LEASE_MS).toISOString()
    await tx.db
      .update(userClock)
      .set({ limitHolds: { ...holds, [id]: { micros, until } } })
      .where(eq(userClock.userId, userId))
    return { kind: "held", id }
  })
}

/** Ends a hold, recording the call's real spend in the same transaction when there is one. */
async function settle(
  db: Db,
  userId: UserId,
  holdId: string,
  row: typeof usageLedger.$inferInsert | null,
): Promise<void> {
  await withUserTx(db, userId, CommandId.parse(crypto.randomUUID()), async (tx) => {
    if (row)
      await tx.db.insert(usageLedger).values(row).onConflictDoNothing({ target: usageLedger.id })
    await tx.db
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
}

export type Metered<T> =
  | { readonly kind: "replayed"; readonly value: T }
  | { readonly kind: "called"; readonly value: T; readonly costMicros: number }
  | { readonly kind: "limit_reached"; readonly resetsAt: Instant }

/**
 * The only way to call a model. The ledger id comes from what caused the call, so:
 * a known id returns the stored value and calls nothing; otherwise the call's worst-case cost is
 * held against the Weekly limit first, then the model is called once, and one row records its
 * real spend and its value as the hold ends. A call that throws or spent nothing (the model was
 * unreachable) ends its hold and records nothing, so a retry calls again.
 */
export async function meteredCall<T>(
  db: Db,
  call: {
    readonly id: string
    readonly userId: UserId
    readonly purpose: UsagePurpose
    readonly now: Instant
    /** From `worstCaseMicros`. Without it the call holds the plan's per-run ceiling. */
    readonly worstCaseMicros?: number
  },
  invoke: () => Promise<ModelAnswer<T>>,
  parse: (stored: unknown) => T | null,
): Promise<Metered<T>> {
  const [prior] = await db
    .select({ result: usageLedger.result })
    .from(usageLedger)
    .where(and(eq(usageLedger.id, call.id), eq(usageLedger.userId, call.userId)))
  const stored = prior ? parse(prior.result) : null
  if (stored !== null) return { kind: "replayed", value: stored }

  const held = await hold(db, call.userId, call.now, call.worstCaseMicros)
  if (held.kind === "limit_reached") return held

  let answer: ModelAnswer<T>
  try {
    answer = await invoke()
  } catch (error) {
    await settle(db, call.userId, held.id, null)
    throw error
  }
  if (!answer.usage) {
    await settle(db, call.userId, held.id, null)
    return { kind: "called", value: answer.value, costMicros: 0 }
  }
  const cost = costMicros(answer.model, answer.usage)
  await settle(db, call.userId, held.id, {
    id: call.id,
    userId: call.userId,
    purpose: call.purpose,
    model: answer.model,
    ...answer.usage,
    costMicros: cost,
    result: answer.value,
  })
  return { kind: "called", value: answer.value, costMicros: cost }
}
