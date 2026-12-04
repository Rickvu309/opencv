import { z } from "zod"
import { defineCommand } from "../../change/index.ts"
import { err, ok } from "../../result.ts"
import { PaperId } from "../ids.ts"
import { type Paper, paperAggregate } from "../paper.ts"
import { remapBlockIds } from "../json.ts"
import { keptJson } from "../ops.ts"

/**
 * The same kept text and look under new block ids, so a Coach edit to the copy never lands on
 * the original. Pending changes stay on the original.
 */
export const paperDuplicate = defineCommand({
  name: "paper.duplicate",
  aggregate: paperAggregate,
  input: z.strictObject({ paperId: PaperId }),
  coach: {
    tool: "derive",
    describe:
      "Make a Tailored copy of a Paper, so you edit the copy and the original stays as it is.",
    policy: () => "auto",
    step: () => ({ kind: "tailored_copy" }),
  },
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
      doc: remapBlockIds(keptJson(source.kind, source.doc), () => ctx.ids.next()),
    }
    return ok({ next: new Map([[id, copy]]), result: { paperId: id } })
  },
})
