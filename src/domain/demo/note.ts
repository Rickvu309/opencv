// The demo command that exercises the write path end to end. OC-06 removes this module.
import { z } from "zod"
import { type AggregateRow, defineAggregate, defineCommand, defineRead } from "../change/index.ts"
import { err, ok } from "../result.ts"
import { toNfc } from "../text.ts"

export const NoteId = z.uuid().brand<"NoteId">()
export type NoteId = z.infer<typeof NoteId>

export type Note = AggregateRow & {
  readonly id: NoteId
  readonly title: string
  readonly text: string
}

export const noteAggregate = defineAggregate<Note>({ name: "note" })

export const noteSet = defineCommand({
  name: "note.set",
  aggregate: noteAggregate,
  input: z.strictObject({
    noteId: NoteId.optional(),
    title: z.string().max(200).optional(),
    text: z.string().max(10_000).optional(),
  }),
  coach: { tool: "never" },
  locate: (input) => (input.noteId ? [input.noteId] : []),
  run(slice, input, ctx) {
    const title = input.title === undefined ? undefined : toNfc(input.title)
    const text = input.text === undefined ? undefined : toNfc(input.text)
    if (input.noteId) {
      const row = slice.get(input.noteId)
      if (!row) return err({ code: "not_found" })
      const next: Note = { ...row, title: title ?? row.title, text: text ?? row.text }
      return ok({ next: new Map([[row.id, next]]), result: { noteId: row.id } })
    }
    const id = ctx.ids.next<NoteId>()
    const created: Note = { id, version: 0, deletedAt: null, title: title ?? "", text: text ?? "" }
    return ok({ next: new Map([[id, created]]), result: { noteId: id } })
  },
})

export const noteGet = defineRead({
  name: "note.get",
  aggregate: noteAggregate,
  input: z.strictObject({ noteId: NoteId }),
  locate: (input) => [input.noteId],
  view(slice, input) {
    const row = slice.get(input.noteId)
    if (!row) return err({ code: "not_found" })
    return ok({ id: row.id, title: row.title, text: row.text, version: row.version })
  },
})
