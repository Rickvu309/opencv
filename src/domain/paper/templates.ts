import { z } from "zod"

/** The one list of Templates. The CSS for each lives in web/features/paper/templates/<id>.css. */
export const TEMPLATES = ["classic", "modern", "compact"] as const
export const TemplateId = z.enum(TEMPLATES)
export type TemplateId = z.infer<typeof TemplateId>

export const PAPER_KINDS = ["cv", "letter"] as const
export const PaperKind = z.enum(PAPER_KINDS)
export type PaperKind = z.infer<typeof PaperKind>

/** The look of a Paper. It lives on the document's top node, so a switch is one undoable step. */
export const Design = z.strictObject({
  template: TemplateId,
  size: z.union([z.literal(10), z.literal(10.5), z.literal(11), z.literal(12)]),
  density: z.enum(["roomy", "normal", "compact"]),
  margins: z.enum(["wide", "normal", "narrow"]),
})
export type Design = z.infer<typeof Design>

export const DEFAULT_DESIGN: Design = {
  template: "classic",
  size: 11,
  density: "normal",
  margins: "normal",
}
