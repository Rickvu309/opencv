import { z } from "zod"
import { defineCommand } from "../../change/index.ts"
import { err, ok } from "../../result.ts"
import { PaperId } from "../ids.ts"
import { paperAggregate } from "../paper.ts"

/** Soft: the row keeps its text for 30 days, and the Coach can never delete. */
export const paperDelete = defineCommand({
  name: "paper.delete",
  aggregate: paperAggregate,
  input: z.strictObject({ paperId: PaperId }),
  coach: { tool: "never" },
  locate: (input) => [input.paperId],
  run(slice, input, ctx) {
    const paper = slice.get(input.paperId)
    if (!paper) return err({ code: "not_found" })
    return ok({
      next: new Map([[paper.id, { ...paper, deletedAt: ctx.clock.now }]]),
      result: { paperId: paper.id },
    })
  },
})
