import { and, desc, eq, gte, sql } from "drizzle-orm"
import { type WeeklyUsage, limitWeek, weeklyUsage } from "../../domain/coach/limit.ts"
import { type PlanId, planOf } from "../../domain/coach/plans.ts"
import type { UserId } from "../../domain/ids.ts"
import { type Instant, Zone, dateFromInstant, instantFromDate } from "../../domain/time.ts"
import { zoneOf } from "../apply/sweep.ts"
import type { Db } from "../db/client.ts"
import { user } from "../db/schema/account.ts"
import { type UsagePurpose, coachRuns, usageLedger } from "../db/schema/coach.ts"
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

/** This week's spend against the plan's Weekly limit. Every ledger purpose counts. */
export async function usageFor(db: Db, userId: UserId, now: Instant): Promise<Usage> {
  const zone = await zoneOf(db, userId)
  const [last] = await db
    .select({ createdAt: coachRuns.createdAt, zone: coachRuns.zone })
    .from(coachRuns)
    .where(eq(coachRuns.userId, userId))
    .orderBy(desc(coachRuns.createdAt))
    .limit(1)
  const lastZone = Zone.safeParse(last?.zone)
  const week = limitWeek(
    now,
    zone,
    last
      ? { at: instantFromDate(last.createdAt), zone: lastZone.success ? lastZone.data : zone }
      : null,
  )
  const [spent] = await db
    .select({ total: sql<number>`coalesce(sum(${usageLedger.costMicros}), 0)::int` })
    .from(usageLedger)
    .where(
      and(eq(usageLedger.userId, userId), gte(usageLedger.createdAt, dateFromInstant(week.start))),
    )
  const [person] = await db.select({ plan: user.plan }).from(user).where(eq(user.id, userId))
  const plan = planOf(person?.plan)
  return { ...weeklyUsage(plan, spent?.total ?? 0, week), plan, zone }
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
 * a known id returns the stored value and calls nothing; otherwise the Weekly limit is checked
 * first, then the model is called once and one row records its spend and its value.
 * A call that spent nothing (the model was unreachable) records nothing, so a retry calls again.
 */
export async function meteredCall<T>(
  db: Db,
  call: {
    readonly id: string
    readonly userId: UserId
    readonly purpose: UsagePurpose
    readonly now: Instant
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

  const usage = await usageFor(db, call.userId, call.now)
  if (usage.reached) return { kind: "limit_reached", resetsAt: usage.resetsAt }

  const answer = await invoke()
  if (!answer.usage) return { kind: "called", value: answer.value, costMicros: 0 }
  const cost = costMicros(answer.model, answer.usage)
  await db
    .insert(usageLedger)
    .values({
      id: call.id,
      userId: call.userId,
      purpose: call.purpose,
      model: answer.model,
      ...answer.usage,
      costMicros: cost,
      result: answer.value,
    })
    .onConflictDoNothing({ target: usageLedger.id })
  return { kind: "called", value: answer.value, costMicros: cost }
}
