import { z } from "zod"
import { defineCommand } from "../../change/index.ts"
import { err, ok } from "../../result.ts"
import { PaperId } from "../ids.ts"
import { type Paper, paperAggregate } from "../paper.ts"
import { remapBlockIds } from "../json.ts"

/** The same text and look under new block ids, so a Coach edit to the copy never lands on the original. */
export const paperDuplicate = defineCommand({
  name: "paper.duplicate",
  aggregate: paperAggregate,
  input: z.strictObject({ paperId: PaperId }),
  coach: { tool: "never" },
  locate: (input) => [input.paperId],
  run(slice, input, ctx) {
    const source = slice.get(input.paperId)
    if (!source) return err({ code: "not_found" })
    const id = ctx.ids.next<string>()
    const copy: Paper = {
      id,
      version: 0,
      deletedAt: null,
      kind: source.kind,
      title: `Copy of ${source.title}`.slice(0, 200),
      doc: remapBlockIds(source.doc, () => ctx.ids.next()),
    }
    return ok({ next: new Map([[id, copy]]), result: { paperId: id } })
  },
})
