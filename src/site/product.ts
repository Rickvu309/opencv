// The product facts the site renders. Stages come from the stage table in `domain/apply`, so
// copy reads stage names from the one declaration instead of typing them.
import { STAGE, STAGES as STAGE_TABLE, type StageId } from "../domain/apply/stages.ts"

export { STAGE, type StageId }

export const STAGES = STAGE_TABLE.map((s) => ({ id: s.id, label: s.name }))

export function stage(id: StageId): string {
  return STAGES.find((s) => s.id === id)?.label ?? id
}

/** "Not now, Maybe?, Applied, Interview, Offer and Closed" */
export const STAGE_LIST = `${STAGES.slice(0, -1)
  .map((s) => s.label)
  .join(", ")} and ${STAGES[STAGES.length - 1]?.label}`

/** The forward path a job takes: "Maybe?, Applied, Interview, Offer" */
export const STAGE_PATH = [STAGE.maybe, STAGE.applied, STAGE.interview, STAGE.offer]
  .map(stage)
  .join(", ")

export const QUIET_DAYS = 30

export const PLANS = {
  free: { name: "Free", price: "$0", period: "a month", open: true },
  pro: { name: "Pro", price: "$9", period: "a month", open: false },
} as const

export type PlanId = keyof typeof PLANS

/** Every call to action on the site goes to one of these two places. */
export type Cta = "log-in" | "waitlist"

const CTA_HREF: Record<Cta, string> = {
  "log-in": "/login",
  // The W6.7 waitlist lives in Settings, behind logging in.
  waitlist: "/settings/billing?waitlist=1",
}

export function cta(kind: Cta): string {
  return CTA_HREF[kind]
}
