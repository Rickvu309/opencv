import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"
import { FAVORITE_KINDS } from "../../../domain/account/favorites.ts"

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().default(sql`now()`)
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().default(sql`now()`)

/**
 * Written by Better Auth, except the preference columns and `version`, which only `prefs.set`
 * changes. The preference columns stay null until the first run fills them.
 */
export const user = pgTable("user", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  timeZone: text("time_zone"),
  startPage: text("start_page"),
  plan: text("plan"),
  notifyEmail: boolean("notify_email"),
  notifyBrowser: boolean("notify_browser"),
  version: integer("version").notNull().default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const session = pgTable(
  "session",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("session_user").on(t.userId)],
)

export const account = pgTable(
  "account",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("account_user").on(t.userId)],
)

export const verification = pgTable(
  "verification",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("verification_identifier").on(t.identifier)],
)

/** One row per emailed code: the send limits and the browser each code is bound to. */
export const loginSends = pgTable(
  "login_sends",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    ip: text("ip").notNull(),
    browserId: text("browser_id").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull(),
    /**
     * HMAC of the code, bound to the address and the browser that asked for it. Null on a send
     * from a release before migration 0013, which can still run during a rollback; such a code
     * never verifies. Make it NOT NULL once no release before 0013 can run (see the runbook).
     */
    codeHash: text("code_hash"),
    attempts: integer("attempts").notNull().default(0),
  },
  (t) => [
    index("login_sends_email").on(t.email, t.sentAt),
    index("login_sends_ip").on(t.ip, t.sentAt),
  ],
)

/** The sidebar's Favorites. Written only by `favorite.toggle`; unfavoriting sets `deleted_at`. */
export const favorites = pgTable(
  "favorites",
  {
    userId: uuid("user_id").notNull(),
    targetId: uuid("target_id").notNull(),
    kind: text("kind", { enum: FAVORITE_KINDS }).notNull(),
    favoritedAt: timestamp("favorited_at", { withTimezone: true }).notNull(),
    version: integer("version").notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.targetId] }),
    check("favorites_kind", sql.raw(`kind in (${FAVORITE_KINDS.map((k) => `'${k}'`).join(", ")})`)),
  ],
)

/** Pro's Waitlist, one row per person. Written only by `waitlist.join`. */
export const waitlist = pgTable("waitlist", {
  userId: uuid("user_id").primaryKey(),
  email: text("email").notNull(),
  joinedAt: timestamp("joined_at", { withTimezone: true }).notNull(),
  version: integer("version").notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  updatedAt: updatedAt(),
})
