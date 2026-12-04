import { sql } from "drizzle-orm"
import { check, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core"

/** Why a model was called. The weekly Coach limit sums every purpose. */
export const USAGE_PURPOSES = ["coach", "capture", "import"] as const
export type UsagePurpose = (typeof USAGE_PURPOSES)[number]

/** One row per model call, written only by `recordModelCall`. The id comes from what caused the call. */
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
