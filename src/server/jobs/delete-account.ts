import { createHash } from "node:crypto"
import { and, eq, gt, or, sql } from "drizzle-orm"
import type { UserId } from "../../domain/ids.ts"
import type { FileStore } from "../coach/attachments.ts"
import { type Db, queryRows } from "../db/client.ts"
import { loginSends, session, user, verification } from "../db/schema/account.ts"
import { files } from "../db/schema/coach.ts"
import type { Mailer } from "../mail.ts"

export type DeleteAccountDeps = {
  readonly db: Db
  readonly store: FileStore
  readonly mailer: Mailer
  /**
   * Asks an outside service to delete what it holds on this person, such as Langfuse traces
   * and PostHog replays. Empty until those services are wired.
   */
  readonly forget: readonly ((userId: UserId) => Promise<void>)[]
}

/** The R2 key of a photo uploaded in W6.4, from the `image` URL it is served at. */
export const photoKey = (userId: string, image: string | null) => {
  const id = /^\/api\/account\/photo\/([0-9a-f-]{36})$/.exec(image ?? "")?.[1]
  return id ? `photos/${userId}/${id}` : null
}

/**
 * W6.5. Deletes the person's R2 objects, then every row that holds their id, in every table,
 * then their user row. Safe to repeat: the objects go first, so a crash before the rows are
 * gone leaves the keys to find again, and a person already deleted is a no-op.
 */
export async function deleteAccount(
  deps: DeleteAccountDeps,
  userId: UserId,
  /** The request's own session, already ended by sign-out, so it is not in `session` any more. */
  current: { readonly token: string; readonly expiresAt: Date } | null = null,
): Promise<{ readonly deleted: boolean }> {
  const [person] = await deps.db
    .select({ email: user.email, image: user.image })
    .from(user)
    .where(eq(user.id, userId))

  const stored = await deps.db
    .select({ key: files.storageKey })
    .from(files)
    .where(eq(files.userId, userId))
  const photo = photoKey(userId, person?.image ?? null)
  for (const key of [...stored.map((f) => f.key), ...(photo ? [photo] : [])]) {
    await deps.store.delete(key)
  }

  await deps.db.transaction(async (tx) => {
    const sessions = await tx
      .select({ token: session.token, expiresAt: session.expiresAt })
      .from(session)
      .where(eq(session.userId, userId))
    const tables = await queryRows<{ table: string }>(
      tx,
      sql`select table_name as "table" from information_schema.columns
          where table_schema = 'public' and column_name = 'user_id'`,
    )
    for (const { table } of tables) {
      await tx.execute(sql`delete from ${sql.identifier(table)} where user_id = ${userId}`)
    }
    if (person) {
      await tx.delete(loginSends).where(eq(loginSends.email, person.email))
      await tx
        .delete(verification)
        .where(
          or(
            sql`right(${verification.identifier}, ${person.email.length}) = ${person.email}`,
            eq(verification.identifier, changeEmailIdentifier(userId)),
          ),
        )
    }
    await tx.delete(user).where(eq(user.id, userId))
    const ended = [...sessions, ...(current && person ? [current] : [])]
    if (ended.length > 0) {
      await tx.insert(verification).values(
        ended.map((s) => ({
          identifier: deletedSessionIdentifier(s.token),
          value: "deleted",
          expiresAt: s.expiresAt,
        })),
      )
    }
  })

  for (const forget of deps.forget) await forget(userId)
  if (person) {
    await deps.mailer.send({
      to: person.email,
      subject: "Your opencv account is deleted",
      text: "Your opencv account, your Papers and your Apply jobs are deleted. If you log in again with this email, you start a new account.",
    })
  }
  return { deleted: Boolean(person) }
}

/** Where a pending "Change email" code lives in `verification`. */
export const changeEmailIdentifier = (userId: string) => `change-email:${userId}`

/**
 * A session token's mark after its account is deleted, kept until the session would have
 * expired, so a tab on another device can say why it was logged out. It holds a hash of the
 * token and nothing about the person.
 */
export const deletedSessionIdentifier = (token: string) =>
  `account-deleted:${createHash("sha256").update(token).digest("hex")}`

/** Whether this session token belonged to an account that has since been deleted. */
export async function wasDeleted(db: Db, token: string, now: Date): Promise<boolean> {
  const [mark] = await db
    .select({ id: verification.id })
    .from(verification)
    .where(
      and(
        eq(verification.identifier, deletedSessionIdentifier(token)),
        gt(verification.expiresAt, now),
      ),
    )
    .limit(1)
  return Boolean(mark)
}
