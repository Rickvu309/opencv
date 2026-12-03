import { ID_NODE_TYPES, type NewBlockId } from "./ids.ts"
import { DEFAULT_DESIGN, type Design, type PaperKind } from "./templates.ts"

/** ProseMirror JSON of a Paper. Its shape is checked against the schema by `parsePaperDoc`. */
export type PaperDocJson = {
  readonly type: string
  readonly attrs?: Readonly<Record<string, unknown>>
  readonly content?: readonly PaperDocJson[]
  readonly marks?: readonly { readonly type: string; readonly attrs?: object }[]
  readonly text?: string
}

/** A new Paper: an empty header for a CV, one empty paragraph for a Letter. */
export function blankPaperJson(
  kind: PaperKind,
  newId: NewBlockId,
  design: Design = DEFAULT_DESIGN,
): PaperDocJson {
  const block = (type: string, content?: PaperDocJson[]): PaperDocJson => ({
    type,
    attrs: { id: newId() },
    ...(content ? { content } : {}),
  })
  const body =
    kind === "cv" ? [block("header", [block("name"), block("contact")])] : [block("paragraph")]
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
