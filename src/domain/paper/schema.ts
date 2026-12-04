import { type MarkSpec, Node, type NodeSpec, Schema } from "prosemirror-model"
import { Plugin, PluginKey, type Transaction } from "prosemirror-state"
import { AddMarkStep, RemoveMarkStep, ReplaceStep } from "prosemirror-transform"
import { type Result, err, ok } from "../result.ts"
import { isNfc } from "../text.ts"
import type { NewBlockId } from "./ids.ts"
import { blankPaperJson } from "./json.ts"
import { LIST_STYLES, MAX_INDENT, Numbering } from "./lists.ts"
import { DEFAULT_DESIGN, Design, type PaperKind } from "./templates.ts"

const id = { id: { default: null } }

/**
 * A pending Coach change on a whole block: inserted, deleted or moved. Inline marks cannot wrap
 * a block boundary, so block changes live here. Only the server writes it.
 */
const suggest = {
  suggest: {
    default: null,
    validate: (value: unknown) => {
      if (value === null) return
      const s = value as { kind?: unknown; changeId?: unknown; runId?: unknown }
      if (
        !["insert", "delete", "move"].includes(s.kind as string) ||
        typeof s.changeId !== "string" ||
        typeof s.runId !== "string"
      )
        throw new RangeError("unexpected suggest")
    },
  },
}

/** An attribute whose value must be one of `values`, so a posted step cannot store another. */
const required = (values: readonly unknown[]) => ({
  validate: (value: unknown) => {
    if (!values.includes(value)) throw new RangeError(`unexpected ${String(value)}`)
  },
})
const oneOf = (fallback: unknown, values: readonly unknown[]) => ({
  default: fallback,
  ...required(values),
})

export const PARAGRAPH_STYLES = ["normal", "title", "subtitle", "h1", "h2", "h3"] as const
export type ParagraphStyle = (typeof PARAGRAPH_STYLES)[number]
export const ALIGNS = ["left", "center", "right", "justify"] as const
export type Align = (typeof ALIGNS)[number]
/** Line spacing as a multiple of the template's line height. */
export const SPACINGS = [1, 1.15, 1.5, 2] as const
export type Spacing = (typeof SPACINGS)[number]
const INDENTS = Array.from({ length: MAX_INDENT + 1 }, (_, i) => i)

/** The marks only the server writes, for Coach changes awaiting Keep or Undo. */
export const CHANGE_MARKS = ["insertion", "deletion"] as const

/** Every node but `doc`, shared by both kinds. The editor builds its Tiptap nodes from these. */
export const PAPER_NODES: Record<string, NodeSpec> = {
  text: { group: "inline" },
  header: { content: "name contact", attrs: id, defining: true },
  name: { content: "text*", marks: "insertion deletion", attrs: id, defining: true },
  contact: { content: "text*", marks: "link insertion deletion", attrs: id, defining: true },
  section: {
    content: "sectionTitle (entry | block)*",
    attrs: { ...id, ...suggest, kind: { default: "custom" } },
    defining: true,
  },
  sectionTitle: { content: "text*", marks: "insertion deletion", attrs: id, defining: true },
  entry: {
    content: "entryTitle entryDate block*",
    attrs: { ...id, ...suggest },
    defining: true,
  },
  entryTitle: { content: "text*", marks: "_", attrs: id, defining: true },
  entryDate: { content: "text*", marks: "insertion deletion", attrs: id, defining: true },
  paragraph: {
    group: "block",
    content: "inline*",
    attrs: {
      ...id,
      ...suggest,
      style: oneOf("normal", PARAGRAPH_STYLES),
      align: oneOf("left", ALIGNS),
      indent: oneOf(0, INDENTS),
      spacing: oneOf(1, SPACINGS),
    },
  },
  list: {
    group: "block",
    content: "listItem+",
    attrs: {
      ...id,
      ...suggest,
      style: oneOf("bullet", LIST_STYLES),
      numbering: oneOf(null, [null, ...Numbering.options]),
      /** Whether a check list strikes its checked items (W4.9). */
      strike: oneOf(true, [true, false]),
    },
  },
  listItem: {
    content: "paragraph",
    attrs: {
      ...id,
      ...suggest,
      checked: oneOf(null, [null, true, false]),
      indent: oneOf(0, INDENTS),
    },
    defining: true,
  },
}

const change = { attrs: { changeId: {}, runId: {} }, inclusive: false, excludes: "" }

/** Text colors and highlights are tokens, so templates and print map them to one palette. */
export const COLOR_TOKENS = ["gray", "red", "orange", "green", "blue", "purple"] as const
export const HIGHLIGHT_TOKENS = ["yellow", "green", "blue", "pink", "gray"] as const

export const PAPER_MARKS: Record<string, MarkSpec> = {
  bold: {},
  italic: {},
  underline: {},
  strike: {},
  link: { attrs: { href: {} }, inclusive: false },
  color: { attrs: { token: required(COLOR_TOKENS) } },
  highlight: { attrs: { token: required(HIGHLIGHT_TOKENS) } },
  font: { attrs: { font: {} } },
  size: { attrs: { px: {} } },
  insertion: change,
  deletion: change,
}

export const DOC_CONTENT = { cv: "header section*", letter: "block+" } as const

export const designAttr = {
  design: {
    default: DEFAULT_DESIGN,
    validate: (value: unknown) => {
      Design.parse(value)
    },
  },
}

export const cvSchema = new Schema({
  nodes: { doc: { content: DOC_CONTENT.cv, attrs: designAttr }, ...PAPER_NODES },
  marks: PAPER_MARKS,
})

export const letterSchema = new Schema({
  nodes: { doc: { content: DOC_CONTENT.letter, attrs: designAttr }, ...PAPER_NODES },
  marks: PAPER_MARKS,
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
  return isNfcDoc(doc) ? ok(doc) : err("not_nfc")
}

export function isNfcDoc(doc: Node): boolean {
  let nfc = true
  doc.descendants((node) => {
    if (node.isText && !isNfc(node.text ?? "")) nfc = false
    return nfc
  })
  return nfc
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

/**
 * Whether every step only typed, deleted or formatted text inside one text block. Such a
 * change cannot add, split or join a block, so block ids, list markers and placeholders
 * outside that block stay as they were. Typing a letter is one of these.
 */
export function isTextOnlyChange(tr: Transaction): boolean {
  return tr.steps.every((step, i) => {
    if (step instanceof AddMarkStep || step instanceof RemoveMarkStep) return true
    if (!(step instanceof ReplaceStep)) return false
    const { slice, from, to } = step as ReplaceStep & { from: number; to: number }
    if (slice.openStart !== 0 || slice.openEnd !== 0) return false
    let inline = true
    slice.content.forEach((node) => {
      if (!node.isInline) inline = false
    })
    const doc = tr.docs[i]!
    const $from = doc.resolve(from)
    return inline && $from.parent.isTextblock && $from.sameParent(doc.resolve(to))
  })
}

const blockIdKey = new PluginKey("blockIds")

/** Assigns block ids on create, split and paste, inside the same undo step as the change. */
export function blockIdPlugin(newId: NewBlockId): Plugin {
  return new Plugin({
    key: blockIdKey,
    appendTransaction(transactions, _old, state) {
      if (!transactions.some((tr) => tr.docChanged)) return null
      if (transactions.every(isTextOnlyChange)) return null
      return assignBlockIds(transactions, state.tr, newId)
    },
  })
}
