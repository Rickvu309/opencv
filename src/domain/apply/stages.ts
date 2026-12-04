import { z } from "zod"

/**
 * The only declaration of stages. The board order, the Postgres enum, the move targets and
 * the stage tone all come from this array. Labels live in `web/i18n`.
 */
export const STAGES = [
  { id: "not_now", name: "Not now", tone: "neutral", quietTracked: false, datedBy: null, seed: [] },
  {
    id: "maybe",
    name: "Maybe?",
    tone: "purple",
    quietTracked: true,
    datedBy: "deadline",
    seed: ["save_post", "tailor_cv", "send_application", "follow_up"],
  },
  {
    id: "applied",
    name: "Applied",
    tone: "blue",
    quietTracked: true,
    datedBy: "follow_up",
    seed: [],
  },
  {
    id: "interview",
    name: "Interview",
    tone: "teal",
    quietTracked: false,
    datedBy: "next_round",
    seed: ["research_company", "practise_questions"],
  },
  {
    id: "offer",
    name: "Offer",
    tone: "green",
    quietTracked: false,
    datedBy: "reply_by",
    seed: ["read_offer", "ask_start_date", "reply"],
  },
  { id: "closed", name: "Closed", tone: "neutral", quietTracked: false, datedBy: null, seed: [] },
] as const

export type StageSpec = (typeof STAGES)[number]
export type StageId = StageSpec["id"]
export type StageTone = StageSpec["tone"]
export type StepTemplate = StageSpec["seed"][number]

export const STAGE_IDS = STAGES.map((s) => s.id) as unknown as readonly [StageId, ...StageId[]]
export const StageId = z.enum(STAGE_IDS)

/** Each stage id by name, so code elsewhere names a stage without writing its literal. */
export const STAGE = Object.fromEntries(STAGE_IDS.map((id) => [id, id])) as {
  readonly [K in StageId]: K
}

/** Where a new job lands, and the column the board always opens. */
export const DEFAULT_STAGE = STAGE.maybe

export function stageSpec(id: StageId): StageSpec {
  return STAGES.find((s) => s.id === id) as StageSpec
}

export const QUIET_STAGE_IDS = STAGES.filter((s) => s.quietTracked).map((s) => s.id)

export const CLOSE_REASONS = ["missed_deadline", "not_selected", "withdrew"] as const
export const CloseReason = z.enum(CLOSE_REASONS)
export type CloseReason = z.infer<typeof CloseReason>

export const STEP_TEMPLATES = [...new Set(STAGES.flatMap((s) => s.seed))] as StepTemplate[]

/** Who sent a job to Not now: the person, or the quiet sweep. */
export const NOT_NOW_WHY = ["person", "quiet"] as const
export type NotNowWhy = (typeof NOT_NOW_WHY)[number]

/** Days without activity before a Maybe? or Applied job moves to Not now. */
export const QUIET_MOVE_DAYS = 30
/** Days without activity before a card shows "Quiet for". */
export const QUIET_STAMP_DAYS = 7
/** Days before the deadline when a card shows "Closes in". */
export const CLOSES_IN_DAYS = 7
/** Quiet days after which an Applied card warns it will move to Not now. */
export const MOVE_WARNING_DAYS = 21
/** The follow-up date is the application day plus this many days. */
export const FOLLOW_UP_DAYS = 7
/** Cards a column shows before "N more". */
export const COLUMN_PAGE = 12
