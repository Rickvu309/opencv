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

/**
 * A new Paper. A CV starts as the W4.2 skeleton: an empty header, then Experience with one
 * empty entry and bullet, Education with one empty entry, and Skills. A Letter starts as one
 * empty paragraph. Placeholders such as "Your name" are decorations, never text.
 */
export function blankPaperJson(
  kind: PaperKind,
  newId: NewBlockId,
  design: Design = DEFAULT_DESIGN,
): PaperDocJson {
  const block = (
    type: string,
    content?: PaperDocJson[],
    attrs: Record<string, unknown> = {},
  ): PaperDocJson => ({
    type,
    attrs: { id: newId(), ...attrs },
    ...(content ? { content } : {}),
  })
  const section = (kind: string, title: string, body: PaperDocJson[]) =>
    block("section", [block("sectionTitle", [{ type: "text", text: title }]), ...body], { kind })
  const entry = (body: PaperDocJson[] = []) =>
    block("entry", [block("entryTitle"), block("entryDate"), ...body])
  const body =
    kind === "cv"
      ? [
          block("header", [block("name"), block("contact")]),
          section("experience", "Experience", [
            entry([block("list", [block("listItem", [block("paragraph")])])]),
          ]),
          section("education", "Education", [entry()]),
          section("skills", "Skills", [block("paragraph")]),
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
