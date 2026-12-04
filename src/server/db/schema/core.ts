import { sql } from "drizzle-orm"
import {
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

/** One row per person. Locking it serializes that person's row writes. */
export const userClock = pgTable("user_clock", {
  userId: uuid("user_id").primaryKey(),
  boardVersion: integer("board_version").notNull().default(0),
  /** The person's local day the quiet sweep last ran, so it runs at most once a day. */
  lastSweptOn: date("last_swept_on", { mode: "string" }),
})

/** What each command changed, written in the same transaction as the change. */
export const receipts = pgTable(
  "receipts",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id").notNull(),
    commandId: uuid("command_id").notNull(),
    command: text("command").notNull(),
    inputHash: text("input_hash").notNull(),
    actor: jsonb("actor").notNull(),
    runId: uuid("run_id"),
    touched: jsonb("touched").notNull(),
    /** A Coach change on a Paper, `{ paperId, changeId }`. Positions move, so it holds no values. */
    handle: jsonb("handle").$type<{ paperId: string; changeId: string }>(),
    undoes: uuid("undoes"),
    response: jsonb("response").notNull(),
    boardVersion: integer("board_version").notNull(),
    /** When the person saw a quiet-sweep move on the board banner. */
    seenAt: timestamp("seen_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  },
  (t) => [
    uniqueIndex("receipts_user_command").on(t.userId, t.commandId),
    index("receipts_user_run").on(t.userId, t.runId),
  ],
)
