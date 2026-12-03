import { eq, sql } from "drizzle-orm"
import { PREFS_ID, type Prefs, prefsAggregate } from "../../domain/commands/prefs-set.ts"
import {
  WAITLIST_ID,
  type WaitlistEntry,
  waitlistAggregate,
} from "../../domain/commands/waitlist-join.ts"
import { DEFAULT_START_PAGE, START_PAGES } from "../../domain/routes.ts"
import { DEFAULT_ZONE, Zone, dateFromInstant, instantFromDate } from "../../domain/time.ts"
import { anchorLimitWeek } from "../coach/limit-week.ts"
import { user, waitlist } from "../db/schema/account.ts"
import type { Repository } from "../registry/repositories.ts"

/** `prefs.set` reads and writes the preference columns of the person's own `user` row. */
export const prefsRepository: Repository<Prefs> = {
  kind: prefsAggregate,
  async load(tx, ids) {
    if (!ids.includes(PREFS_ID)) return new Map()
    const [row] = await tx.db.select().from(user).where(eq(user.id, tx.userId))
    if (!row) return new Map()
    const zone = Zone.safeParse(row.timeZone)
    const prefs: Prefs = {
      id: PREFS_ID,
      version: row.version,
      deletedAt: null,
      timeZone: zone.success ? zone.data : DEFAULT_ZONE,
      startPage: START_PAGES.find((p) => p === row.startPage) ?? DEFAULT_START_PAGE,
      notifyEmail: row.notifyEmail ?? true,
      notifyBrowser: row.notifyBrowser ?? true,
    }
    return new Map([[PREFS_ID, prefs]])
  },
  /** W6.1. The Weekly limit keeps the week it began in the old zone, so pin it before the change. */
  async beforeWrites(tx, before, next, now) {
    const was = before.get(PREFS_ID)?.timeZone
    const will = next.get(PREFS_ID)?.timeZone
    if (was && will && was !== will) await anchorLimitWeek(tx, now)
  },
  writes(tx, _before, next) {
    return [...next.values()].map((p) =>
      tx.db
        .update(user)
        .set({
          timeZone: p.timeZone,
          startPage: p.startPage,
          notifyEmail: p.notifyEmail,
          notifyBrowser: p.notifyBrowser,
          version: sql`${user.version} + 1`,
          updatedAt: sql`now()`,
        })
        .where(eq(user.id, tx.userId)),
    )
  },
}

export const waitlistRepository: Repository<WaitlistEntry> = {
  kind: waitlistAggregate,
  async load(tx, ids) {
    if (!ids.includes(WAITLIST_ID)) return new Map()
    const [row] = await tx.db.select().from(waitlist).where(eq(waitlist.userId, tx.userId))
    if (!row) return new Map()
    const entry: WaitlistEntry = {
      id: WAITLIST_ID,
      version: row.version,
      deletedAt: row.deletedAt ? instantFromDate(row.deletedAt) : null,
      email: row.email,
      joinedAt: instantFromDate(row.joinedAt),
    }
    return new Map([[WAITLIST_ID, entry]])
  },
  writes(tx, _before, next) {
    return [...next.values()].map((w) => {
      const values = {
        email: w.email,
        joinedAt: dateFromInstant(w.joinedAt),
        deletedAt: w.deletedAt ? dateFromInstant(w.deletedAt) : null,
        updatedAt: sql`now()`,
      }
      return tx.db
        .insert(waitlist)
        .values({ userId: tx.userId, version: 1, ...values })
        .onConflictDoUpdate({
          target: waitlist.userId,
          set: { ...values, version: sql`${waitlist.version} + 1` },
        })
    })
  },
}
