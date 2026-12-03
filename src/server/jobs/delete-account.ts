import { eq, or, sql } from "drizzle-orm"
import type { UserId } from "../../domain/ids.ts"
import type { FileStore } from "../coach/attachments.ts"
import { type Db, queryRows } from "../db/client.ts"
import { loginSends, user, verification } from "../db/schema/account.ts"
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
