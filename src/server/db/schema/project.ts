import { sql } from "drizzle-orm"
import { index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core"
import type { ProjectItem } from "../../../domain/project/project.ts"

/** The sidebar's Projects. Written only by the `project.*` commands, which bump `version`. */
export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id").notNull(),
    name: text("name").notNull(),
    items: jsonb("items").$type<ProjectItem[]>().notNull().default(sql`'[]'::jsonb`),
    version: integer("version").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [index("projects_user_created").on(t.userId, t.createdAt)],
)
