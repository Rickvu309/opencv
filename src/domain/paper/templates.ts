import { z } from "zod"

/** The one list of Templates. The CSS for each lives in web/features/paper/templates/<id>.css. */
export const TEMPLATES = ["classic", "modern", "compact"] as const
export const TemplateId = z.enum(TEMPLATES)
export type TemplateId = z.infer<typeof TemplateId>

export const PAPER_KINDS = ["cv", "letter"] as const
export const PaperKind = z.enum(PAPER_KINDS)
export type PaperKind = z.infer<typeof PaperKind>

/**
 * The Font menu's faces: open, self-hosted, with full Vietnamese coverage. Proprietary
 * names (Calibri, Times New Roman and others) map onto these in the menu.
 */
export const FONTS = [
  "inter",
  "amatic-sc",
  "anton",
  "carlito",
  "comfortaa",
  "cousine",
  "eb-garamond",
  "gelasio",
  "inconsolata",
  "lexend",
  "lobster",
  "lora",
  "merriweather",
  "montserrat",
  "noto-sans",
  "nunito",
  "patrick-hand",
  "playpen-sans",
  "tinos",
] as const
export const FontId = z.enum(FONTS)
export type FontId = z.infer<typeof FontId>

/** Base sizes in points. Each renders as a whole number of pixels. */
export const SIZES = [10, 10.5, 11, 12] as const
export type Size = (typeof SIZES)[number]

/** The look of a Paper. It lives on the document's top node, so a switch is one undoable step. */
export const Design = z.strictObject({
  template: TemplateId,
  font: FontId.default("inter"),
  size: z.union([z.literal(10), z.literal(10.5), z.literal(11), z.literal(12)]),
  density: z.enum(["roomy", "normal", "compact"]),
  margins: z.enum(["wide", "normal", "narrow"]),
})
export type Design = z.infer<typeof Design>

export const DEFAULT_DESIGN: Design = {
  template: "classic",
  font: "inter",
  size: 11,
  density: "normal",
  margins: "normal",
}
