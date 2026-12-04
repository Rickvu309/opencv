import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"
import {
  CLOSE_REASONS,
  NOT_NOW_WHY,
  STAGE,
  STAGE_IDS,
  STEP_TEMPLATES,
} from "../../../domain/apply/stages.ts"

export const jobStage = pgEnum("job_stage", STAGE_IDS)

const inList = (column: string, values: readonly string[]) =>
  sql.raw(`${column} in (${values.map((v) => `'${v}'`).join(", ")})`)
const stageNeeds = (stage: string, columns: readonly string[]) =>
  sql.raw(`stage <> '${stage}' or (${columns.map((c) => `${c} is not null`).join(" and ")})`)
const localDate = (name: string) => date(name, { mode: "string" })

/** One row per job. Written only by the dispatcher; `number` is per person and never reused. */
export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id").notNull(),
    number: integer("number").notNull(),
    stage: jobStage("stage").notNull(),
    role: text("role").notNull(),
    company: text("company").notNull(),
    deadline: localDate("deadline"),
    url: text("url"),
    canonicalKey: text("canonical_key"),
    cvPaperId: uuid("cv_paper_id"),
    appliedOn: localDate("applied_on"),
    sentPaperId: uuid("sent_paper_id"),
    sentSnapshotId: uuid("sent_snapshot_id"),
    followUpOn: localDate("follow_up_on"),
    replyBy: localDate("reply_by"),
    offerTerms: text("offer_terms"),
    offerStartsOn: localDate("offer_starts_on"),
    closedOn: localDate("closed_on"),
    closeReason: text("close_reason", { enum: CLOSE_REASONS }),
    notNowSince: localDate("not_now_since"),
    notNowWhy: text("not_now_why", { enum: NOT_NOW_WHY }),
    note: text("note").notNull().default(""),
    stageEnteredAt: timestamp("stage_entered_at", { withTimezone: true }).notNull(),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).notNull(),
    version: integer("version").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("jobs_user_number").on(t.userId, t.number),
    uniqueIndex("jobs_user_canonical_key")
      .on(t.userId, t.canonicalKey)
      .where(sql`${t.deletedAt} is null and ${t.canonicalKey} is not null`),
    index("jobs_user_stage").on(t.userId, t.stage),
    check("jobs_number_positive", sql`${t.number} > 0`),
    check("jobs_applied_facts", stageNeeds(STAGE.applied, ["applied_on", "follow_up_on"])),
    check("jobs_closed_facts", stageNeeds(STAGE.closed, ["closed_on"])),
    check("jobs_not_now_facts", stageNeeds(STAGE.not_now, ["not_now_since", "not_now_why"])),
    check(
      "jobs_close_reason",
      sql`close_reason is null or ${inList("close_reason", CLOSE_REASONS)}`,
    ),
    check("jobs_not_now_why", sql`not_now_why is null or ${inList("not_now_why", NOT_NOW_WHY)}`),
  ],
)

/** A job's steps in one ordered list. A seeded step has a template key, a typed one has a label. */
export const jobSteps = pgTable(
  "job_steps",
  {
    id: uuid("id").primaryKey(),
    jobId: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull(),
    position: integer("position").notNull(),
    template: text("template", { enum: STEP_TEMPLATES as [string, ...string[]] }),
    label: text("label"),
    done: boolean("done").notNull().default(false),
    seededFor: jobStage("seeded_for"),
  },
  (t) => [
    index("job_steps_job").on(t.jobId, t.position),
    check("job_steps_text", sql`(template is null) <> (label is null)`),
    check("job_steps_template", sql`template is null or ${inList("template", STEP_TEMPLATES)}`),
  ],
)

export const jobInterviews = pgTable(
  "job_interviews",
  {
    id: uuid("id").primaryKey(),
    jobId: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull(),
    round: integer("round").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    place: text("place"),
    withWhom: text("with_whom"),
  },
  (t) => [
    index("job_interviews_job").on(t.jobId, t.round),
    check("job_interviews_round_positive", sql`${t.round} > 0`),
  ],
)
