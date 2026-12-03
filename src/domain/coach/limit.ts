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
 * The week the limit counts. `anchor` is the week stored when it began, in the zone the person
 * had then, so a zone change takes effect at the next week boundary and never starts a week
 * early. Once the anchor ends, the week runs from that boundary to Monday 07:00 in the current
 * zone, so no spend is counted in two weeks.
 */
export function limitWeek(now: Instant, zone: Zone, anchor: Week | null): Week {
  if (anchor && compareInstants(now, anchor.start) >= 0 && compareInstants(now, anchor.end) < 0) {
    return anchor
  }
  const week = weekOf(now, zone)
  if (
    anchor &&
    compareInstants(anchor.end, now) <= 0 &&
    compareInstants(anchor.end, week.start) > 0
  ) {
    return { start: anchor.end, end: week.end }
  }
  return week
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
