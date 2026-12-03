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

/** A stored limit week and the zone it ends in. */
export type LimitAnchor = Week & { readonly zone: Zone }

const WEEK_MS = 7 * 86_400_000

/**
 * The week the limit counts. `anchor` is the week stored when it began, so a zone change takes
 * effect only at that week's end. The week after a zone change starts at that end and runs to
 * the first Monday 07:00 in the new zone at least seven days later, so no week is shorter than
 * seven days and no spend counts in two weeks.
 */
export function limitWeek(now: Instant, zone: Zone, anchor: LimitAnchor | null): Week {
  if (anchor && compareInstants(now, anchor.start) >= 0 && compareInstants(now, anchor.end) < 0) {
    return { start: anchor.start, end: anchor.end }
  }
  const week = weekOf(now, zone)
  if (!anchor || anchor.zone === zone || compareInstants(now, anchor.end) < 0) return week
  const first = firstWeekIn(zone, anchor.end)
  return compareInstants(now, first.end) < 0 ? first : week
}

function firstWeekIn(zone: Zone, start: Instant): Week {
  const sevenDaysOn = new Date(Date.parse(start) + WEEK_MS).toISOString() as Instant
  const containing = weekOf(sevenDaysOn, zone)
  return {
    start,
    end: compareInstants(containing.start, sevenDaysOn) === 0 ? containing.start : containing.end,
  }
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
