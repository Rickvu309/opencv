// Repository for the demo note.set command. OC-06 removes it.
import { and, eq, inArray, sql } from "drizzle-orm"
import type { Note, NoteId } from "../../domain/demo/note.ts"
import { noteAggregate } from "../../domain/demo/note.ts"
import { dateFromInstant, instantFromDate } from "../../domain/time.ts"
import { demoNotes } from "../db/schema/demo.ts"
import type { Repository } from "../registry/repositories.ts"

export const noteRepository: Repository<Note> = {
  kind: noteAggregate,
  async load(tx, ids) {
    if (ids.length === 0) return new Map()
    const rows = await tx.db
      .select()
      .from(demoNotes)
      .where(and(eq(demoNotes.userId, tx.userId), inArray(demoNotes.id, [...ids])))
    return new Map(
      rows.map((r) => [
        r.id,
        {
          id: r.id as NoteId,
          version: r.version,
          deletedAt: r.deletedAt ? instantFromDate(r.deletedAt) : null,
          title: r.title,
          text: r.text,
        },
      ]),
    )
  },
  async save(tx, before, next) {
    for (const row of next.values()) {
      const values = {
        title: row.title,
        text: row.text,
        deletedAt: row.deletedAt ? dateFromInstant(row.deletedAt) : null,
        updatedAt: sql`now()`,
      }
      const prior = before.get(row.id)
      if (!prior) {
        await tx.db
          .insert(demoNotes)
          .values({ id: row.id, userId: tx.userId, version: 1, ...values })
      } else {
        await tx.db
          .update(demoNotes)
          .set({ ...values, version: prior.version + 1 })
          .where(and(eq(demoNotes.id, row.id), eq(demoNotes.userId, tx.userId)))
      }
    }
  },
}
