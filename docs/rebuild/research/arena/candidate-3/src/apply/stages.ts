import { z } from "zod"
import type { LocalDate, PaperId } from "../kernel/ids"

/**
 * THE stage declaration. Everything else derives: the Postgres enum (drizzle pgEnum over
 * STAGE_IDS), the column order, the Move-to rail, the Coach schema, the colours, and the
 * public landing's figures (site/content.ts imports this table; it never writes a stage name).
 */
export const STAGES = [
  { id: "not_now", label: "Not now", quiet: false, steps: [] },
  { id: "maybe", label: "Maybe?", quiet: true, steps: ["Save the job post", "Tailor my CV", "Send the application", "Follow up a week later"] },
  { id: "applied", label: "Applied", quiet: true, steps: [] },
  { id: "interview", label: "Interview", quiet: false, steps: ["Research the company", "Practise three questions"] },
  { id: "offer", label: "Offer", quiet: false, steps: ["Read the offer letter", "Ask about the start date", "Reply by the deadline"] },
  { id: "closed", label: "Closed", quiet: false, steps: [] },
] as const

export type StageId = (typeof STAGES)[number]["id"]
export const STAGE_IDS = STAGES.map((s) => s.id) as readonly StageId[]
export const QUIET_AFTER_DAYS = 30

export const ClosedReason = z.enum(["missed_deadline", "not_selected", "withdrew", "other"])
export type ClosedReason = z.infer<typeof ClosedReason>

const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform((s) => s as LocalDate)
const paperId = z.string().min(1).transform((s) => s as PaperId)

/**
 * What entering each stage requires. Keyed by StageId with `satisfies`, so adding a row to
 * STAGES without adding its entry schema here does not compile (hand-synced list -> build error).
 */
export const ENTRY = {
  not_now: z.object({ to: z.literal("not_now"), why: z.enum(["person", "quiet"]) }),
  maybe: z.object({ to: z.literal("maybe") }),
  // sentPaperId is nullable: a person can apply with a CV from outside the app.
  // Papers are looked up and frozen by the Paper context, not trusted from here.
  applied: z.object({ to: z.literal("applied"), appliedOn: localDate, sentPaperId: paperId.nullable() }),
  interview: z.object({ to: z.literal("interview") }),
  offer: z.object({ to: z.literal("offer") }),
  closed: z.object({ to: z.literal("closed"), reason: ClosedReason.nullable() }),
} satisfies { [K in StageId]: z.ZodType<{ to: K }> }

export type StageEntry = z.infer<(typeof ENTRY)[StageId]>
export const StageEntrySchema: z.ZodType<StageEntry> = z.union([
  ENTRY.not_now, ENTRY.maybe, ENTRY.applied, ENTRY.interview, ENTRY.offer, ENTRY.closed,
])
