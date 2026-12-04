import { z } from "zod"
import { defineCommand } from "../../change/index.ts"
import { ok } from "../../result.ts"
import { DEFAULT_TITLE, type Paper, PaperTitle, paperAggregate } from "../paper.ts"
import { blankPaperJson } from "../json.ts"
import { PaperKind } from "../templates.ts"

/** New in the library. Block ids come from the command id, so the optimistic run and the server agree. */
export const paperCreate = defineCommand({
  name: "paper.create",
  aggregate: paperAggregate,
  input: z.strictObject({ kind: PaperKind, title: PaperTitle.optional() }),
  coach: { tool: "never" },
  locate: () => [],
  run(_slice, input, ctx) {
    const id = ctx.ids.next<string>()
    const paper: Paper = {
      id,
      version: 0,
      deletedAt: null,
      kind: input.kind,
      title: input.title ?? DEFAULT_TITLE,
      doc: blankPaperJson(input.kind, () => ctx.ids.next()),
    }
    return ok({ next: new Map([[id, paper]]), result: { paperId: id } })
  },
})
