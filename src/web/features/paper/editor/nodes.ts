import { type AnyExtension, Mark, Node, getSchema } from "@tiptap/core"
import type { DOMOutputSpec, MarkSpec, Node as PmNode, NodeSpec, Schema } from "@tiptap/pm/model"
import {
  DOC_CONTENT,
  PAPER_MARKS,
  PAPER_NODES,
  designAttr,
} from "../../../../domain/paper/schema.ts"
import type { PaperKind } from "../../../../domain/paper/templates.ts"

type Attrs = Record<string, unknown>
type Dom = { readonly tag: string; readonly attrs?: (attrs: Attrs) => Attrs }

const data =
  (...names: string[]) =>
  (attrs: Attrs) =>
    Object.fromEntries(
      names.map((n) => [
        `data-${n}`,
        attrs[n] == null ? null : String(attrs[n] as string | number),
      ]),
    )

/** The same tags and classes the read-only page uses, so one template CSS styles both. */
const NODE_DOM: Record<string, Dom & { readonly parse?: string[] }> = {
  header: { tag: "header.p-header" },
  name: { tag: "h1.p-name" },
  contact: { tag: "p.p-contact" },
  section: { tag: "section.p-section", attrs: (a) => ({ "data-section": a.kind }) },
  sectionTitle: { tag: "h2.p-section-title" },
  entry: { tag: "div.p-entry" },
  entryTitle: { tag: "p.p-entry-title" },
  entryDate: { tag: "p.p-entry-date" },
  paragraph: { tag: "p.p-para", attrs: data("style", "align", "indent", "spacing"), parse: ["p"] },
  list: { tag: "div.p-list", attrs: data("style", "numbering", "strike"), parse: ["ul", "ol"] },
  listItem: { tag: "div.p-item", attrs: data("checked", "indent"), parse: ["li"] },
}

const MARK_DOM: Record<string, Dom & { readonly parse?: string[] }> = {
  bold: { tag: "strong", parse: ["b"] },
  italic: { tag: "em", parse: ["i"] },
  underline: { tag: "u" },
  strike: { tag: "s", parse: ["del", "strike"] },
  link: { tag: "span.p-link", attrs: data("href") },
  color: { tag: "span.p-color", attrs: (a) => ({ "data-color": a.token }) },
  highlight: { tag: "span.p-highlight", attrs: (a) => ({ "data-highlight": a.token }) },
  font: { tag: "span.p-font", attrs: data("font") },
  size: { tag: "span.p-size", attrs: data("px") },
  insertion: { tag: "ins", attrs: (a) => ({ "data-change-id": a.changeId }) },
  deletion: { tag: "del", attrs: (a) => ({ "data-change-id": a.changeId }) },
}

/** Only the server writes change marks, so a paste never brings one in. */
const NEVER_PARSED = new Set(["insertion", "deletion", "link"])

function split(tag: string): { name: string; className?: string } {
  const [name, className] = tag.split(".")
  return { name: name!, ...(className ? { className } : {}) }
}

function render(dom: Dom, attrs: Attrs, hole: boolean): DOMOutputSpec {
  const { name, className } = split(dom.tag)
  const suggest = attrs.suggest as { kind?: string; changeId?: string } | null | undefined
  const out: Attrs = {
    ...(className ? { class: className } : {}),
    ...dom.attrs?.(attrs),
    ...(suggest ? { "data-suggest": suggest.kind, "data-change-id": suggest.changeId } : {}),
  }
  for (const key of Object.keys(out)) if (out[key] == null) delete out[key]
  return hole ? [name, out, 0] : [name, out]
}

/** Every schema attribute becomes a Tiptap attribute that renders through `render` above. */
function tiptapAttrs(spec: NodeSpec | MarkSpec) {
  return () =>
    Object.fromEntries(
      Object.entries(spec.attrs ?? {}).map(([key, attr]) => [
        key,
        {
          default: "default" in attr ? attr.default : undefined,
          rendered: false,
          keepOnSplit: key !== "id" && key !== "suggest",
        },
      ]),
    )
}

const parseFromAttrs = (name: string) => (el: HTMLElement) => {
  const fromData = (key: string) => {
    const raw = el.getAttribute(`data-${key}`)
    if (raw === null) return undefined
    if (raw === "true" || raw === "false") return raw === "true"
    const n = Number(raw)
    return Number.isNaN(n) ? raw : n
  }
  const attrs: Attrs = {}
  for (const key of Object.keys(PAPER_NODES[name]?.attrs ?? {})) {
    if (key === "id" || key === "suggest") continue
    const value = fromData(key)
    if (value !== undefined) attrs[key] = value
  }
  if (name === "list" && el.tagName === "OL") attrs.style = "numbered"
  return attrs
}

function paperNode(name: string, spec: NodeSpec): AnyExtension {
  const dom = NODE_DOM[name]
  return Node.create({
    name,
    ...(spec.group ? { group: spec.group } : {}),
    ...(spec.content ? { content: spec.content } : {}),
    ...(spec.marks !== undefined ? { marks: spec.marks } : {}),
    ...(spec.defining ? { defining: true } : {}),
    addAttributes: tiptapAttrs(spec),
    parseHTML: () =>
      dom
        ? [
            { tag: dom.tag, getAttrs: parseFromAttrs(name) },
            ...(dom.parse ?? []).map((tag) => ({
              tag,
              priority: 40,
              getAttrs: parseFromAttrs(name),
            })),
          ]
        : [],
    renderHTML: ({ node }: { node: PmNode }) => render(dom ?? { tag: "div" }, node.attrs, true),
  })
}

function paperMark(name: string, spec: MarkSpec): AnyExtension {
  const dom = MARK_DOM[name]!
  return Mark.create({
    name,
    ...(spec.inclusive !== undefined ? { inclusive: spec.inclusive } : {}),
    ...(spec.excludes !== undefined ? { excludes: spec.excludes } : {}),
    addAttributes: tiptapAttrs(spec),
    parseHTML: () =>
      NEVER_PARSED.has(name) ? [] : [dom.tag, ...(dom.parse ?? [])].map((tag) => ({ tag })),
    renderHTML: ({ mark }) => render(dom, mark.attrs, true),
  })
}

/**
 * The Paper schema as Tiptap extensions, built from the domain's node and mark specs, so the
 * steps a tab sends apply unchanged to the server's copy.
 */
export function paperExtensions(kind: PaperKind): AnyExtension[] {
  const doc = Node.create({
    name: "doc",
    topNode: true,
    content: DOC_CONTENT[kind],
    addAttributes: () => ({ design: { default: designAttr.design.default, rendered: false } }),
  })
  const text = Node.create({ name: "text", group: "inline" })
  const nodes = Object.entries(PAPER_NODES)
    .filter(([name]) => name !== "text")
    .map(([name, spec]) => paperNode(name, spec))
  const marks = Object.entries(PAPER_MARKS).map(([name, spec]) => paperMark(name, spec))
  return [doc, text, ...nodes, ...marks]
}

export function paperSchema(kind: PaperKind): Schema {
  return getSchema(paperExtensions(kind))
}
