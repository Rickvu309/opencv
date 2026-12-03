import { type Instant, type Week, type Zone, compareInstants, weekOf } from "../time.ts"
import { PLANS, type PlanId } from "./plans.ts"

export type WeeklyUsage = {
  readonly usedMicros: number
  readonly limitMicros: number
  /** Whole percent used, 0 to 100, rounded down so "100% used" only shows when the limit is reached. */
  readonly percent: number
  readonly reached: boolean
  readonly resetsAt: Instant
}

/**
 * The week the limit counts. It starts Monday 07:00 in the zone the person had when the week
 * began, so a zone change takes effect at the next week boundary and never starts a week early.
 */
export function limitWeek(
  now: Instant,
  zone: Zone,
  previous: { readonly at: Instant; readonly zone: Zone } | null,
): Week {
  if (previous) {
    const week = weekOf(previous.at, previous.zone)
    if (compareInstants(now, week.end) < 0) return week
  }
  return weekOf(now, zone)
}

export function weeklyUsage(plan: PlanId, usedMicros: number, week: Week): WeeklyUsage {
  const limitMicros = PLANS[plan].weeklyLimitMicros
  const reached = usedMicros >= limitMicros
  return {
    usedMicros,
    limitMicros,
    percent: reached ? 100 : Math.min(99, Math.floor((usedMicros * 100) / limitMicros)),
    reached,
    resetsAt: week.end,
  }
}
