import { and, eq, sql } from "drizzle-orm"
import type { CommandId, UserId } from "../../domain/ids.ts"
import type { Db } from "./client.ts"
import { receipts, userClock } from "./schema/core.ts"

/** A connection scoped to one person. Every query through it filters by `userId`. */
export type Tx = { readonly userId: UserId; readonly db: Db }

/** A transaction that holds the person's `user_clock` row lock. */
export type LockedTx = Tx & { readonly boardVersion: number }

/** The stored answer of an earlier command with the same id. */
export type PriorReceipt = {
  readonly command: string
  readonly inputHash: string
  readonly response: unknown
}

/**
 * Opens a transaction, locks the person's `user_clock` row and looks up `commandId` in the same
 * statement, so all of one person's row writes queue on a single lock and never deadlock on
 * each other. The lookup reads the snapshot from before any lock wait, so it can miss a receipt
 * the writer it waited on committed; the receipts unique index catches that case.
 */
export async function withUserTx<T>(
  db: Db,
  userId: UserId,
  commandId: CommandId,
  fn: (tx: LockedTx, prior: PriorReceipt | null) => Promise<T>,
): Promise<T> {
  return inLine(userId, () =>
    db.transaction(async (t) => {
      const locked =
        (await lockClock(t, userId, commandId)) ?? (await createClock(t, userId, commandId))
      return fn({ userId, db: t, boardVersion: locked.boardVersion }, locked.prior)
    }),
  )
}

/** One person's writes waiting on this replica. Past this, a burst is refused, not queued. */
export const MAX_IN_LINE = 32

/** Thrown when a person already has `MAX_IN_LINE` writes waiting on this replica. */
export class LineFull extends Error {
  constructor() {
    super("too many writes waiting for one person")
  }
}

const lines = new Map<UserId, { tail: Promise<unknown>; waiting: number }>()

/**
 * Runs one person's transactions on this replica one at a time, in arrival order. Every command
 * bumps the locked `user_clock` row, and Postgres does not queue waiters fairly across row
 * versions, so without this line a burst from one person starves some of its commands. The
 * row lock still orders writers across replicas.
 */
function inLine<T>(userId: UserId, run: () => Promise<T>): Promise<T> {
  const line = lines.get(userId) ?? { tail: Promise.resolve(), waiting: 0 }
  if (line.waiting >= MAX_IN_LINE) return Promise.reject(new LineFull())
  line.waiting += 1
  const turn = line.tail.then(run)
  const done = turn.then(
    () => undefined,
    () => undefined,
  )
  line.tail = done
  lines.set(userId, line)
  void done.then(() => {
    line.waiting -= 1
    if (line.waiting === 0 && lines.get(userId) === line) lines.delete(userId)
  })
  return turn
}

/** Reads a receipt with a fresh snapshot, so it sees receipts committed during a lock wait. */
export async function priorReceipt(tx: Tx, commandId: CommandId): Promise<PriorReceipt | null> {
  const [row] = await tx.db
    .select({
      command: receipts.command,
      inputHash: receipts.inputHash,
      response: receipts.response,
    })
    .from(receipts)
    .where(and(eq(receipts.userId, tx.userId), eq(receipts.commandId, commandId)))
    .limit(1)
  return row ?? null
}

type Locked = { readonly boardVersion: number; readonly prior: PriorReceipt | null }

/** One round trip for every write after a person's first. The lock is held until commit. */
async function lockClock(db: Db, userId: UserId, commandId: CommandId): Promise<Locked | null> {
  const prior = sql<PriorReceipt | null>`(
    select json_build_object('command', ${receipts.command}, 'inputHash', ${receipts.inputHash}, 'response', ${receipts.response})
    from ${receipts}
    where ${receipts.userId} = ${userId} and ${receipts.commandId} = ${commandId}
  )`
  const [row] = await db
    .select({ boardVersion: userClock.boardVersion, prior })
    .from(userClock)
    .where(eq(userClock.userId, userId))
    .for("update")
  return row ?? null
}

async function createClock(db: Db, userId: UserId, commandId: CommandId): Promise<Locked> {
  await db.insert(userClock).values({ userId }).onConflictDoNothing()
  const locked = await lockClock(db, userId, commandId)
  if (!locked) throw new Error("user_clock row missing after insert")
  return locked
}

/** A read-only view for one person. It takes no lock. */
export function userRead(db: Db, userId: UserId): Tx {
  return { userId, db }
}
