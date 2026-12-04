import { sql } from "drizzle-orm"
import {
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
import type { PaperDocJson } from "../../../domain/paper/json.ts"
import { PAPER_KINDS } from "../../../domain/paper/templates.ts"

const inList = (column: string, values: readonly string[]) =>
  sql.raw(`${column} in (${values.map((v) => `'${v}'`).join(", ")})`)

/**
 * `kind`, `title` and `deleted_at` are written by the dispatcher, which bumps `version`.
 * `doc` and `doc_version` are written by the step log, except when a command creates the row.
 */
export const papers = pgTable(
  "papers",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id").notNull(),
    kind: text("kind", { enum: PAPER_KINDS }).notNull(),
    title: text("title").notNull(),
    doc: jsonb("doc").$type<PaperDocJson>().notNull(),
    docVersion: integer("doc_version").notNull().default(0),
    version: integer("version").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    /** The block the person is typing in and its ancestors, from their last step batch. */
    typingIds: text("typing_ids").array(),
    typingAt: timestamp("typing_at", { withTimezone: true }),
  },
  (t) => [
    index("papers_user_updated").on(t.userId, t.updatedAt),
    check("papers_kind", inList("kind", PAPER_KINDS)),
  ],
)

/** One row per accepted step. `version` is the document version the step produced. */
export const paperSteps = pgTable(
  "paper_steps",
  {
    paperId: uuid("paper_id")
      .notNull()
      .references(() => papers.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    clientId: text("client_id").notNull(),
    seq: integer("seq").notNull(),
    step: jsonb("step").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  },
  (t) => [
    primaryKey({ columns: [t.paperId, t.version] }),
    uniqueIndex("paper_steps_client_seq").on(t.paperId, t.clientId, t.seq),
  ],
)

export const SNAPSHOT_KINDS = ["periodic", "recovery", "sent"] as const

/**
 * Version history. A periodic one lets the log drop steps; a recovery one keeps a tab's text
 * after a gap; a sent one freezes the CV a job was applied with.
 */
export const paperSnapshots = pgTable(
  "paper_snapshots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    paperId: uuid("paper_id")
      .notNull()
      .references(() => papers.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull(),
    kind: text("kind", { enum: SNAPSHOT_KINDS }).notNull(),
    version: integer("version").notNull(),
    doc: jsonb("doc").$type<PaperDocJson>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  },
  (t) => [
    index("paper_snapshots_paper").on(t.paperId, t.createdAt),
    check("paper_snapshots_kind", inList("kind", SNAPSHOT_KINDS)),
  ],
)

export const PAPER_OP_STATUSES = ["pending", "kept", "undone", "replaced"] as const
export type PaperOpStatus = (typeof PAPER_OP_STATUSES)[number]

/**
 * One row per Coach change on a Paper, written by the step log in the same transaction as the
 * change's steps. The id is the change id, derived from the run and the tool call, so a retried
 * tool call finds its row and writes nothing twice.
 */
export const paperOps = pgTable(
  "paper_ops",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id").notNull(),
    paperId: uuid("paper_id")
      .notNull()
      .references(() => papers.id, { onDelete: "cascade" }),
    runId: uuid("run_id").notNull(),
    toolUseId: text("tool_use_id").notNull(),
    op: jsonb("op").notNull(),
    status: text("status", { enum: PAPER_OP_STATUSES }).notNull(),
    /** The document version the change produced. */
    docVersion: integer("doc_version").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (t) => [
    index("paper_ops_run").on(t.userId, t.runId),
    index("paper_ops_paper").on(t.paperId, t.status),
    check("paper_ops_status", inList("status", PAPER_OP_STATUSES)),
  ],
)
