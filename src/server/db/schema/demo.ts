// The demo note.set table. OC-06 drops it with the demo command.
import { sql } from "drizzle-orm"
import { index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core"

export const demoNotes = pgTable(
  "demo_notes",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id").notNull(),
    title: text("title").notNull(),
    text: text("text").notNull(),
    version: integer("version").notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
  },
  (t) => [index("demo_notes_user").on(t.userId)],
)
