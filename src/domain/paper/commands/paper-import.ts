import { z } from "zod"
import { defineCommand } from "../../change/index.ts"
import { err, ok } from "../../result.ts"
import { remapBlockIds } from "../json.ts"
import type { PaperDocJson } from "../json.ts"
import { type Paper, PaperTitle, paperAggregate } from "../paper.ts"
import { parsePaperDoc } from "../schema.ts"

/** A source line the import could not place. Its text is the file's own, never the model's. */
export const UnplacedLine = z.strictObject({
  line: z.number().int().positive(),
  text: z.string().min(1).max(2_000),
})
export type UnplacedLine = z.infer<typeof UnplacedLine>

/**
 * "Turn my old CV into a Paper": a new CV from an uploaded file's mapped text. The server
 * sends it after the no-invention guard, with the lines it left out, so a repeat of the same
 * import replays the receipt with the same lines.
 */
export const paperImport = defineCommand({
  name: "paper.import",
  aggregate: paperAggregate,
  input: z.strictObject({
    title: PaperTitle,
    doc: z.record(z.string(), z.unknown()),
    unplaced: z.array(UnplacedLine).max(600),
  }),
  coach: { tool: "never" },
  locate: () => [],
  run(_slice, input, ctx) {
    const parsed = parsePaperDoc("cv", input.doc)
    if (!parsed.ok) return err({ code: "schema", path: "doc", message: parsed.error })
    const id = ctx.ids.next<string>()
    const paper: Paper = {
      id,
      version: 0,
      deletedAt: null,
      kind: "cv",
      title: input.title,
      doc: remapBlockIds(parsed.value.toJSON() as PaperDocJson, () => ctx.ids.next()),
    }
    return ok({
      next: new Map([[id, paper]]),
      result: { paperId: id, unplaced: input.unplaced },
    })
  },
})
