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

/**
 * What Pro adds over Free, in English. The pricing page renders this list; the app's
 * translated copy (web/i18n/settings.ts) has a test that keeps it equal.
 */
export const PRO_PERKS = ["A higher weekly Coach limit"] as const

/** The plan stored on the person, read at the edge. Anything unknown is Free. */
export function planOf(stored: string | null | undefined): PlanId {
  return stored === "pro" ? "pro" : "free"
}

/** US dollars per million tokens, which is also micro-dollars per token. */
export type Price = {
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

/** The models a server-side fallback may answer with in place of the one asked. */
const FALLBACK_MODELS: Readonly<Record<string, readonly string[]>> = {
  "claude-sonnet-5-5": ["claude-sonnet-5"],
  "claude-opus-5-5": ["claude-opus-4-8"],
}

export function priceOf(model: string): Price {
  const price = PRICES[model] ?? PRICES[model.replace(/-\d{8}$/, "")]
  if (!price) throw new Error(`no price for model ${model}`)
  return price
}

/** The dearest a call to `model` can be billed per token, counting the models a fallback may use. */
export function worstPriceOf(model: string): Price {
  return (FALLBACK_MODELS[model] ?? []).map(priceOf).reduce(
    (worst, p) => ({
      input: Math.max(worst.input, p.input),
      output: Math.max(worst.output, p.output),
      cacheRead: Math.max(worst.cacheRead, p.cacheRead),
      cacheWrite: Math.max(worst.cacheWrite, p.cacheWrite),
    }),
    priceOf(model),
  )
}
