import { eq } from "drizzle-orm"
import { type LimitAnchor, limitWeek } from "../../domain/coach/limit.ts"
import type { UserId } from "../../domain/ids.ts"
import {
  DEFAULT_ZONE,
  type Instant,
  type Week,
  Zone,
  dateFromInstant,
  instantFromDate,
} from "../../domain/time.ts"
import type { Db } from "../db/client.ts"
import { user } from "../db/schema/account.ts"
import { userClock } from "../db/schema/core.ts"
import type { LockedTx } from "../db/user-tx.ts"

/** The Weekly limit's week stored on `user_clock` with its zone, or null before the first one. */
export async function storedLimitWeek(db: Db, userId: UserId): Promise<LimitAnchor | null> {
  const [clock] = await db
    .select({
      start: userClock.limitWeekStart,
      end: userClock.limitWeekEnd,
      zone: userClock.limitZone,
    })
    .from(userClock)
    .where(eq(userClock.userId, userId))
  const zone = Zone.safeParse(clock?.zone)
  if (!clock?.start || !clock.end || !zone.success) return null
  return { start: instantFromDate(clock.start), end: instantFromDate(clock.end), zone: zone.data }
}

/**
 * Stores the week the limit counts now, in the zone the person has now, unless a week is
 * already stored for this moment. Runs before every model call and before a time-zone change,
 * so the stored zone is always the one the week began in.
 */
export async function anchorLimitWeek(tx: LockedTx, now: Instant): Promise<Week> {
  const [person] = await tx.db
    .select({ timeZone: user.timeZone })
    .from(user)
    .where(eq(user.id, tx.userId))
  const parsed = Zone.safeParse(person?.timeZone)
  const zone = parsed.success ? parsed.data : DEFAULT_ZONE
  const anchor = await storedLimitWeek(tx.db, tx.userId)
  const week = limitWeek(now, zone, anchor)
  if (anchor?.start === week.start && anchor.end === week.end) return week
  await tx.db
    .update(userClock)
    .set({
      limitZone: zone,
      limitWeekStart: dateFromInstant(week.start),
      limitWeekEnd: dateFromInstant(week.end),
    })
    .where(eq(userClock.userId, tx.userId))
  return week
}
