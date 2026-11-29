/**
 * The only plan table. Billing (W6.3), usage (W6.2), the cap notice, the model map AND the kept
 * landing's /pricing page read it, so the landing can no longer claim "billed monthly in USD by
 * card" or "Early access to Proof and Pitch" while the app says otherwise.
 * `weeklyBudgetMicros` and the models are set by gate G3 (placeholders until then).
 */
export const PLANS = [
  {
    id: "free",
    priceUsdMonth: 0,
    purchasable: true,
    weeklyBudgetMicros: 0, // G3
    maxRunMicros: 0, // G3: hard ceiling per run so "a running run finishes" stays bounded
    models: { chat: "claude-haiku-5-5", hard: "claude-haiku-5-5" },
    perks: ["coach_basic_model", "unlimited_papers", "apply_board"],
  },
  {
    id: "pro",
    priceUsdMonth: 9,
    purchasable: false, // waitlist only in v1 (W6.7 to W6.9)
    weeklyBudgetMicros: 0, // G3
    maxRunMicros: 0, // G3
    models: { chat: "claude-sonnet-5-5", hard: "claude-opus-5-5" },
    perks: ["coach_stronger_model", "more_coach", "priority_support"],
  },
] as const satisfies readonly PlanDef[];

export type ModelId = "claude-haiku-5-5" | "claude-sonnet-5-5" | "claude-opus-5-5";
export type PerkKey = "coach_basic_model" | "coach_stronger_model" | "more_coach" | "priority_support" | "unlimited_papers" | "apply_board";
type PlanDef = {
  readonly id: string;
  readonly priceUsdMonth: number;
  readonly purchasable: boolean;
  readonly weeklyBudgetMicros: number;
  readonly maxRunMicros: number;
  readonly models: { readonly chat: ModelId; readonly hard: ModelId };
  readonly perks: readonly PerkKey[];
};
export type PlanId = (typeof PLANS)[number]["id"];

/**
 * Price per million tokens in micro-dollars, by model. Versioned by `since` so a price change
 * does not rewrite past ledger rows (each row stores its computed cost).
 */
export const PRICES: readonly { readonly model: ModelId; readonly since: string; readonly inPerM: number; readonly outPerM: number; readonly cacheReadPerM: number; readonly cacheWritePerM: number }[] = [];
