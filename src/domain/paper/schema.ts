import { type MarkSpec, Node, type NodeSpec, Schema } from "prosemirror-model"
import { Plugin, PluginKey, type Transaction } from "prosemirror-state"
import { type Result, err, ok } from "../result.ts"
import { isNfc } from "../text.ts"
import type { NewBlockId } from "./ids.ts"
import { blankPaperJson } from "./json.ts"
import { DEFAULT_DESIGN, type Design, type PaperKind } from "./templates.ts"

const id = { id: { default: null } }

/** The marks only the server writes, for Coach changes awaiting Keep or Undo. */
export const CHANGE_MARKS = ["insertion", "deletion"] as const

const nodes: Record<string, NodeSpec> = {
  text: { group: "inline" },
  header: { content: "name contact", attrs: id, defining: true },
  name: { content: "text*", marks: "", attrs: id, defining: true },
  contact: { content: "text*", marks: "link insertion deletion", attrs: id, defining: true },
  section: {
    content: "sectionTitle (entry | block)*",
    attrs: { ...id, kind: { default: "custom" } },
    defining: true,
  },
  sectionTitle: { content: "text*", marks: "insertion deletion", attrs: id, defining: true },
  entry: { content: "entryTitle entryDate block*", attrs: id, defining: true },
  entryTitle: { content: "text*", marks: "_", attrs: id, defining: true },
  entryDate: { content: "text*", marks: "insertion deletion", attrs: id, defining: true },
  paragraph: {
    group: "block",
    content: "inline*",
    attrs: { ...id, style: { default: "normal" }, align: { default: "left" } },
  },
  list: {
    group: "block",
    content: "listItem+",
    attrs: { ...id, style: { default: "bullet" }, numbering: { default: null } },
  },
  listItem: { content: "paragraph", attrs: { ...id, checked: { default: null } }, defining: true },
}

const change = { attrs: { changeId: {}, runId: {} }, inclusive: false, excludes: "" }

const marks: Record<string, MarkSpec> = {
  bold: {},
  italic: {},
  underline: {},
  strike: {},
  link: { attrs: { href: {} }, inclusive: false },
  color: { attrs: { token: {} } },
  highlight: { attrs: { token: {} } },
  font: { attrs: { font: {} } },
  size: { attrs: { px: {} } },
  insertion: change,
  deletion: change,
}

const designAttr = { design: { default: DEFAULT_DESIGN } }

export const cvSchema = new Schema({
  nodes: { doc: { content: "header section*", attrs: designAttr }, ...nodes },
  marks,
})

export const letterSchema = new Schema({
  nodes: { doc: { content: "block+", attrs: designAttr }, ...nodes },
  marks,
})

export function schemaFor(kind: PaperKind): Schema {
  return kind === "cv" ? cvSchema : letterSchema
}

/** A new Paper as a node. Placeholders are decorations, never text. */
export function createPaperDoc(
  kind: PaperKind,
  newId: NewBlockId,
  design: Design = DEFAULT_DESIGN,
): Node {
  return schemaFor(kind).nodeFromJSON(blankPaperJson(kind, newId, design))
}

/** Parses stored or posted JSON into a schema-valid node with NFC text, or says why not. */
export function parsePaperDoc(kind: PaperKind, json: unknown): Result<Node, "schema" | "not_nfc"> {
  let doc: Node
  try {
    doc = Node.fromJSON(schemaFor(kind), json)
    doc.check()
  } catch {
    return err("schema")
  }
  let nfc = true
  doc.descendants((node) => {
    if (node.isText && !isNfc(node.text ?? "")) nfc = false
    return nfc
  })
  return nfc ? ok(doc) : err("not_nfc")
}

/**
 * Gives an id to every block that lacks one or repeats one. A block outside the changed
 * ranges keeps its id, so a paste or a split never renames a block the person did not touch.
 */
export function assignBlockIds(
  transactions: readonly Transaction[],
  tr: Transaction,
  newId: NewBlockId,
): Transaction | null {
  const changed = changedRanges(transactions)
  const touched = (from: number, to: number) =>
    changed.some(([start, end]) => from < end && to > start)

  const kept = new Set<string>()
  tr.doc.descendants((node, pos) => {
    const blockId = node.attrs.id as string | null | undefined
    if (blockId && !touched(pos, pos + node.nodeSize)) kept.add(blockId)
  })

  const seen = new Set<string>()
  let changedAny = false
  tr.doc.descendants((node, pos) => {
    if (!("id" in node.attrs)) return
    const blockId = node.attrs.id as string | null
    const inside = touched(pos, pos + node.nodeSize)
    if (!blockId || seen.has(blockId) || (inside && kept.has(blockId))) {
      const fresh = newId()
      tr.setNodeAttribute(pos, "id", fresh)
      seen.add(fresh)
      changedAny = true
    } else {
      seen.add(blockId)
    }
  })
  return changedAny ? tr : null
}

/** The positions in the final document that the transactions inserted or replaced. */
function changedRanges(transactions: readonly Transaction[]): [number, number][] {
  let ranges: [number, number][] = []
  for (const tr of transactions) {
    ranges = ranges.map(([from, to]) => [tr.mapping.map(from, -1), tr.mapping.map(to, 1)])
    tr.mapping.maps.forEach((map, i) => {
      const rest = tr.mapping.slice(i + 1)
      map.forEach((_oldStart, _oldEnd, newStart, newEnd) => {
        ranges.push([rest.map(newStart, -1), rest.map(newEnd, 1)])
      })
    })
  }
  return ranges
}

const blockIdKey = new PluginKey("blockIds")

/** Assigns block ids on create, split and paste, inside the same undo step as the change. */
export function blockIdPlugin(newId: NewBlockId): Plugin {
  return new Plugin({
    key: blockIdKey,
    appendTransaction(transactions, _old, state) {
      if (!transactions.some((tr) => tr.docChanged)) return null
      return assignBlockIds(transactions, state.tr, newId)
    },
  })
}
