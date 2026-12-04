import type { UserId } from "../../domain/ids.ts"
import type { Db } from "../db/client.ts"
import { type UsagePurpose, usageLedger } from "../db/schema/coach.ts"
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

/**
 * Writes one ledger row for one model call. The id comes from what caused the call, so a
 * retried request records its call once.
 */
export async function recordModelCall(
  db: Db,
  call: {
    readonly id: string
    readonly userId: UserId
    readonly purpose: UsagePurpose
    readonly model: string
    readonly usage: ModelUsage
  },
): Promise<void> {
  await db
    .insert(usageLedger)
    .values({
      id: call.id,
      userId: call.userId,
      purpose: call.purpose,
      model: call.model,
      ...call.usage,
      costMicros: costMicros(call.model, call.usage),
    })
    .onConflictDoNothing({ target: usageLedger.id })
}
