import type { Micros } from "../kernel/ids"

export type PlanId = "free" | "pro"

export interface PlanDef {
  readonly id: PlanId
  readonly label: string
  readonly priceUsdPerMonth: number
  /** Whether a person can buy it. Pro is false in v1: waitlist only. */
  readonly open: boolean
  /** TODO(G3): set from the eval. Weekly Coach budget in micro-dollars. */
  readonly weeklyBudgetMicros: Micros
  readonly coachModel: "claude-haiku-5-5" | "claude-sonnet-5-5" | "claude-opus-5-5"
}

/**
 * One table, three readers: Coach quota, Settings billing, and the public pricing page.
 * The landing never types "$9" or "Free": site/content.ts derives them from here, and the
 * prerender audit fails if the rendered page disagrees.
 */
export const PLANS = {
  free: { id: "free", label: "Free", priceUsdPerMonth: 0, open: true, weeklyBudgetMicros: 0 as Micros, coachModel: "claude-haiku-5-5" },
  pro: { id: "pro", label: "Pro", priceUsdPerMonth: 9, open: false, weeklyBudgetMicros: 0 as Micros, coachModel: "claude-sonnet-5-5" },
} as const satisfies Record<PlanId, PlanDef>
