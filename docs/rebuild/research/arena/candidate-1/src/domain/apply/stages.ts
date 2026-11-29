/**
 * The only declaration of stages. Board column order, the Move to rail, drop targets, the
 * Postgres enum (pgEnum("stage", STAGE_IDS)), the job.move tool schema, quiet tracking and
 * step seeding all read this array. UI labels live in web/i18n as Record<Stage, MessageDescriptor>,
 * which the compiler forces to be exhaustive, so the labels cannot drift from this table and
 * domain/ never imports Lingui.
 *
 * Enforcement of "no other stage literal": an oxlint rule over src/** (excluding tests and this
 * file) flags string literals equal to a stage id. A *type* test cannot see literals in other
 * files, so the plan's "type test" is replaced by the lint rule.
 */
export const STAGES = [
  { id: "not_now", tone: "neutral", quietTracked: false, seed: [], datedBy: "notNowSince" },
  { id: "maybe", tone: "neutral", quietTracked: true, seed: ["save_post", "tailor_cv", "send_application", "follow_up"], datedBy: "deadline" },
  { id: "applied", tone: "blue", quietTracked: true, seed: [], datedBy: "followUpDue" },
  { id: "interview", tone: "purple", quietTracked: false, seed: ["research_company", "practise_questions"], datedBy: "nextInterview" },
  { id: "offer", tone: "green", quietTracked: false, seed: ["read_offer", "ask_start_date", "reply_by_deadline"], datedBy: "replyBy" },
  { id: "closed", tone: "neutral", quietTracked: false, seed: [], datedBy: "closedOn" },
] as const satisfies readonly StageDef[];

export type StageTone = "neutral" | "purple" | "blue" | "teal" | "green";
export type StepTemplateKey =
  | "save_post" | "tailor_cv" | "send_application" | "follow_up"
  | "research_company" | "practise_questions"
  | "read_offer" | "ask_start_date" | "reply_by_deadline";
export type DatedBy = "notNowSince" | "deadline" | "followUpDue" | "nextInterview" | "replyBy" | "closedOn";

type StageDef = {
  readonly id: string;
  readonly tone: StageTone;
  /** Quiet days count and the 30-day sweep apply. Only Maybe? and Applied. */
  readonly quietTracked: boolean;
  /** Steps seeded once, on first entry. Stored as template keys so labels translate. */
  readonly seed: readonly StepTemplateKey[];
  /** Which fact orders the column ("needs you next"). */
  readonly datedBy: DatedBy;
};

export type Stage = (typeof STAGES)[number]["id"];
export const STAGE_IDS = STAGES.map((s) => s.id) as unknown as readonly [Stage, ...Stage[]];

export const QUIET_SWEEP_DAYS = 30;
export const QUIET_STAMP_DAYS = 7;
export const CLOSES_SOON_DAYS = 7;

export function stageDef(stage: Stage): (typeof STAGES)[number] {
  const def = STAGES.find((s) => s.id === stage);
  if (!def) throw new Error(`unknown stage ${stage}`);
  return def;
}

export const CLOSED_REASONS = ["missed_deadline", "not_selected", "withdrew", "other"] as const;
export type ClosedReason = (typeof CLOSED_REASONS)[number];
