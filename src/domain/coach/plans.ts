// From gate G3, 2026-11-30 (docs/rebuild/spikes/g3.md). Costs are micro-dollars from each response's usage.
export const PLANS = {
  free: { model: "claude-sonnet-5-5", weeklyLimitMicros: 500_000, perRunCeilingMicros: 150_000 },
  pro: {
    model: "claude-sonnet-5-5",
    hardRunModel: "claude-opus-5-5",
    weeklyLimitMicros: 1_500_000,
    perRunCeilingMicros: 450_000,
  },
} as const

export type PlanId = keyof typeof PLANS
export type Plan = (typeof PLANS)[PlanId]

/** The plan stored on the person, read at the edge. Anything unknown is Free. */
export function planOf(stored: string | null | undefined): PlanId {
  return stored === "pro" ? "pro" : "free"
}
