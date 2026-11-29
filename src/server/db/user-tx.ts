import { eq } from "drizzle-orm"
import type { UserId } from "../../domain/ids.ts"
import type { Db } from "./client.ts"
import { userClock } from "./schema/core.ts"

/** A connection scoped to one person. Every query through it filters by `userId`. */
export type Tx = { readonly userId: UserId; readonly db: Db }

/** A transaction that holds the person's `user_clock` row lock. */
export type LockedTx = Tx & { readonly boardVersion: number }

/**
 * Opens a transaction and locks the person's `user_clock` row, so all of one person's
 * row writes queue on a single lock and never deadlock on each other.
 */
export async function withUserTx<T>(
  db: Db,
  userId: UserId,
  fn: (tx: LockedTx) => Promise<T>,
): Promise<T> {
  return db.transaction(async (t) => {
    await t.insert(userClock).values({ userId }).onConflictDoNothing()
    const [clock] = await t
      .select({ boardVersion: userClock.boardVersion })
      .from(userClock)
      .where(eq(userClock.userId, userId))
      .for("update")
    if (!clock) throw new Error("user_clock row missing after upsert")
    return fn({ userId, db: t, boardVersion: clock.boardVersion })
  })
}

/** A read-only view for one person. It takes no lock. */
export function userRead(db: Db, userId: UserId): Tx {
  return { userId, db }
}
