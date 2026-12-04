import { z } from "zod"
import { defineCommand } from "../../change/index.ts"
import { err, ok } from "../../result.ts"
import { PaperId } from "../ids.ts"
import { PaperTitle, paperAggregate } from "../paper.ts"

export const paperRename = defineCommand({
  name: "paper.rename",
  aggregate: paperAggregate,
  input: z.strictObject({ paperId: PaperId, title: PaperTitle }),
  coach: { tool: "never" },
  locate: (input) => [input.paperId],
  run(slice, input) {
    const paper = slice.get(input.paperId)
    if (!paper) return err({ code: "not_found" })
    const result = { paperId: paper.id, title: input.title }
    if (paper.title === input.title) return ok({ next: new Map(), result })
    return ok({ next: new Map([[paper.id, { ...paper, title: input.title }]]), result })
  },
})
