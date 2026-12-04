import { ID_NODE_TYPES, type NewBlockId } from "./ids.ts"
import type { ParagraphStyle } from "./schema.ts"
import { DEFAULT_DESIGN, type Design, type PaperKind } from "./templates.ts"

/** ProseMirror JSON of a Paper. Its shape is checked against the schema by `parsePaperDoc`. */
export type PaperDocJson = {
  readonly type: string
  readonly attrs?: Readonly<Record<string, unknown>>
  readonly content?: readonly PaperDocJson[]
  readonly marks?: readonly { readonly type: string; readonly attrs?: object }[]
  readonly text?: string
}

/**
 * A new Paper. A CV starts as the W4.2 skeleton in styled paragraphs: an empty name and contact
 * line, then Experience with one empty role and bullet, Education with one empty school, and
 * Skills. A Letter starts as one empty paragraph. Placeholders such as "Your name" are
 * decorations, never text.
 */
export function blankPaperJson(
  kind: PaperKind,
  newId: NewBlockId,
  design: Design = DEFAULT_DESIGN,
): PaperDocJson {
  const block = (type: string, content?: PaperDocJson[], attrs: Record<string, unknown> = {}) => ({
    type,
    attrs: { id: newId(), ...attrs },
    ...(content ? { content } : {}),
  })
  const para = (style: ParagraphStyle, text = "") =>
    block("paragraph", text ? [{ type: "text", text }] : undefined, { style })
  const body =
    kind === "cv"
      ? [
          para("title"),
          para("subtitle"),
          para("h1", "Experience"),
          para("h3"),
          block("list", [block("listItem", [para("normal")])]),
          para("h1", "Education"),
          para("h3"),
          para("h1", "Skills"),
          para("normal"),
        ]
      : [block("paragraph")]
  return { type: "doc", attrs: { design }, content: body }
}

/** The same Paper with a fresh id on every block, for a duplicate. Text and marks stay as they are. */
export function remapBlockIds(json: PaperDocJson, newId: NewBlockId): PaperDocJson {
  const attrs =
    json.attrs && "id" in json.attrs && ID_NODE_TYPES.includes(json.type)
      ? { ...json.attrs, id: newId() }
      : json.attrs
  return {
    ...json,
    ...(attrs ? { attrs } : {}),
    ...(json.content ? { content: json.content.map((c) => remapBlockIds(c, newId)) } : {}),
  }
}
