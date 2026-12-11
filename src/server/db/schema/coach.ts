import type { WritingLength } from "../../../domain/coach/writing.ts"
import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"
import {
  PROPOSAL_STATUSES,
  RUN_STATUSES,
  type RunEvent,
  UNFINISHED_STATUSES,
} from "../../../domain/coach/events.ts"

/** Why a model was called. The weekly Coach limit sums every purpose. */
export const USAGE_PURPOSES = ["coach", "capture", "import"] as const
export type UsagePurpose = (typeof USAGE_PURPOSES)[number]

/**
 * One row per model call, written only by `meteredCall`. The id comes from what caused the call,
 * and `result` holds what the call produced, so a replay answers from it without calling again.
 */
export const usageLedger = pgTable(
  "usage_ledger",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id").notNull(),
    purpose: text("purpose", { enum: USAGE_PURPOSES }).notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
    cacheWriteTokens: integer("cache_write_tokens").notNull().default(0),
    /** Millionths of a US dollar at the day's prices. */
    costMicros: integer("cost_micros").notNull(),
    result: jsonb("result"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  },
  (t) => [
    index("usage_ledger_user_created").on(t.userId, t.createdAt),
    check(
      "usage_ledger_purpose",
      sql.raw(`purpose in (${USAGE_PURPOSES.map((p) => `'${p}'`).join(", ")})`),
    ),
  ],
)

const inList = (column: string, values: readonly string[]) =>
  sql.raw(`${column} in (${values.map((v) => `'${v}'`).join(", ")})`)

export const coachChats = pgTable(
  "coach_chats",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id").notNull(),
    title: text("title").notNull(),
    /** The Paper the chat was started on, for "Chats on this CV" (W4.13). */
    paperId: uuid("paper_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
  },
  (t) => [
    index("coach_chats_user_updated").on(t.userId, t.updatedAt),
    index("coach_chats_paper").on(t.userId, t.paperId),
  ],
)

export type MessageContext = {
  readonly paperId?: string
  readonly selection?: string
  readonly jobNumbers?: readonly number[]
  /** The composer's Writing settings: the Coach writes into the Paper, at this length. */
  readonly writing?: { readonly length: WritingLength }
}

/** What the person sent. `run_id` stays null while the message waits behind a working run. */
export const coachMessages = pgTable(
  "coach_messages",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id").notNull(),
    chatId: uuid("chat_id").notNull(),
    text: text("text").notNull(),
    fileIds: jsonb("file_ids").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    /** The open Paper and the selected text when the message was sent from the editor (W4.12). */
    context: jsonb("context").$type<MessageContext>(),
    runId: uuid("run_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  },
  (t) => [index("coach_messages_chat_created").on(t.chatId, t.createdAt)],
)

/** One model message of a run's own conversation, in Anthropic's shape, so a resumed run replays it. */
export type TranscriptEntry = { readonly role: "user" | "assistant"; readonly content: unknown[] }

export const coachRuns = pgTable(
  "coach_runs",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id").notNull(),
    chatId: uuid("chat_id").notNull(),
    messageId: uuid("message_id").notNull(),
    status: text("status", { enum: RUN_STATUSES }).notNull(),
    model: text("model").notNull(),
    ceilingMicros: integer("ceiling_micros").notNull(),
    costMicros: integer("cost_micros").notNull().default(0),
    /** The zone the Weekly limit counted this run's week in. */
    zone: text("zone").notNull(),
    turn: integer("turn").notNull().default(0),
    nextSeq: integer("next_seq").notNull().default(0),
    transcript: jsonb("transcript").$type<TranscriptEntry[]>().notNull().default(sql`'[]'::jsonb`),
    /** The open Question, so its answer can close the right tool call. */
    awaiting: jsonb("awaiting").$type<{
      questionId: string
      toolUseId: string
      /** Results of the other tool calls in the same reply, sent with the answer. */
      results: unknown[]
    } | null>(),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    cancelRequested: boolean("cancel_requested").notNull().default(false),
    workedMs: integer("worked_ms").notNull().default(0),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  },
  (t) => [
    uniqueIndex("coach_runs_one_unfinished")
      .on(t.userId)
      .where(inList("status", UNFINISHED_STATUSES)),
    index("coach_runs_chat").on(t.chatId, t.createdAt),
    index("coach_runs_lease").on(t.status, t.leaseUntil),
    check("coach_runs_status", inList("status", RUN_STATUSES)),
  ],
)

export const coachRunEvents = pgTable(
  "coach_run_events",
  {
    runId: uuid("run_id").notNull(),
    seq: integer("seq").notNull(),
    turn: integer("turn").notNull(),
    event: jsonb("event").$type<RunEvent>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  },
  (t) => [primaryKey({ columns: [t.runId, t.seq] })],
)

/** A `confirm` tool call waiting on the person. Approve dispatches `input` with `expect`. */
export const coachProposals = pgTable(
  "coach_proposals",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id").notNull(),
    runId: uuid("run_id").notNull(),
    toolUseId: text("tool_use_id").notNull(),
    command: text("command").notNull(),
    input: jsonb("input").notNull(),
    expect: jsonb("expect").$type<{ id: string; version: number }[]>().notNull(),
    summary: text("summary").notNull(),
    status: text("status", { enum: PROPOSAL_STATUSES }).notNull().default("open"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  },
  (t) => [
    uniqueIndex("coach_proposals_run_tool").on(t.runId, t.toolUseId),
    check("coach_proposals_status", inList("status", PROPOSAL_STATUSES)),
  ],
)

/** An attached file. The bytes live in R2 (a local folder in development) under `storage_key`. */
export const files = pgTable(
  "files",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id").notNull(),
    name: text("name").notNull(),
    mediaType: text("media_type").notNull(),
    size: integer("size").notNull(),
    pages: integer("pages"),
    storageKey: text("storage_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  },
  (t) => [index("files_user_created").on(t.userId, t.createdAt)],
)
