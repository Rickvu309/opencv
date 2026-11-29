/** Plan table. One declaration feeds quota, the billing board, the pricing page tokens and the model choice. Numbers are G3 outputs, unmeasured. */
export const MODELS = { haiku: "claude-haiku-5-5", sonnet: "claude-sonnet-5-5", opus: "claude-opus-5-5" } as const;
export type ModelId = (typeof MODELS)[keyof typeof MODELS];

export interface Plan {
  readonly id: "free" | "pro";
  readonly label: string;
  readonly priceUsdPerMonth: number;
  /** Weekly Coach budget in micro-dollars. */
  readonly budgetMicros: number;
  readonly model: ModelId;
  readonly hardModel: ModelId | null;
  /** A single run may spend at most this fraction of the weekly budget (closes the "a running run always finishes" overshoot). */
  readonly runCeilingFraction: number;
  readonly open: boolean;
}

export const PLANS = {
  free: { id: "free", label: "Free", priceUsdPerMonth: 0, budgetMicros: 150_000, model: MODELS.haiku, hardModel: null, runCeilingFraction: 0.3, open: true }, // G3
  pro: { id: "pro", label: "Pro", priceUsdPerMonth: 9, budgetMicros: 2_000_000, model: MODELS.sonnet, hardModel: MODELS.opus, runCeilingFraction: 0.25, open: false }, // waitlist in v1
} as const satisfies Record<string, Plan>;
export type PlanId = keyof typeof PLANS;
