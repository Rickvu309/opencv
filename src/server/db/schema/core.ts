import { sql } from "drizzle-orm"
import {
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
    undoes: uuid("undoes"),
    response: jsonb("response").notNull(),
    boardVersion: integer("board_version").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`),
  },
  (t) => [
    uniqueIndex("receipts_user_command").on(t.userId, t.commandId),
    index("receipts_user_run").on(t.userId, t.runId),
  ],
)
