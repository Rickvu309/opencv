import { toggleMark as pmToggleMark, splitBlock } from "@tiptap/pm/commands"
import { Fragment, type MarkType, type Node, type ResolvedPos } from "@tiptap/pm/model"
import { type Command, type EditorState, TextSelection, type Transaction } from "@tiptap/pm/state"
import { type ListStyle, MAX_INDENT, type Numbering } from "../../../../domain/paper/lists.ts"
import type { Align, ParagraphStyle, Spacing } from "../../../../domain/paper/schema.ts"
import { DEFAULT_DESIGN, Design, SIZES } from "../../../../domain/paper/templates.ts"

export type { Command }

/** Marks the toolbar writes. Change marks belong to the server. */
export const FORMAT_MARKS = [
  "bold",
  "italic",
  "underline",
  "strike",
  "link",
  "color",
  "highlight",
  "font",
  "size",
] as const
export type FormatMark = (typeof FORMAT_MARKS)[number]

type Found = { readonly node: Node; readonly pos: number }

/** Nodes of the given types that the selection touches, outermost first. */
function nodesInSelection(state: EditorState, types: readonly string[]): Found[] {
  const { from, to } = state.selection
  const out: Found[] = []
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (types.includes(node.type.name)) out.push({ node, pos })
  })
  return out
}

/** The nearest ancestor of `$pos` with this type name. */
function findAncestor($pos: ResolvedPos, type: string): (Found & { depth: number }) | null {
  for (let d = $pos.depth; d > 0; d--) {
    const node = $pos.node(d)
    if (node.type.name === type) return { node, pos: $pos.before(d), depth: d }
  }
  return null
}

const setAttr =
  (types: readonly string[], attr: string, value: unknown): Command =>
  (state, dispatch) => {
    const targets = nodesInSelection(state, types)
    if (targets.length === 0) return false
    if (dispatch) {
      const tr = state.tr
      for (const { pos } of targets) tr.setNodeAttribute(pos, attr, value)
      dispatch(tr.scrollIntoView())
    }
    return true
  }

export const setStyle = (style: ParagraphStyle) => setAttr(["paragraph"], "style", style)
export const setAlign = (align: Align) => setAttr(["paragraph"], "align", align)
export const setSpacing = (spacing: Spacing) => setAttr(["paragraph"], "spacing", spacing)

export const toggleMark =
  (name: "bold" | "italic" | "underline" | "strike"): Command =>
  (state, dispatch) =>
    pmToggleMark(state.schema.marks[name]!)(state, dispatch)

/** Sets a mark with attributes on the selection, or removes it when `attrs` is null. */
export const setMark =
  (name: "link" | "color" | "highlight", attrs: Record<string, unknown> | null): Command =>
  (state, dispatch) => {
    const type = state.schema.marks[name]!
    const { from, to, empty } = state.selection
    if (empty) return false
    if (dispatch) {
      const tr = state.tr.removeMark(from, to, type)
      if (attrs) tr.addMark(from, to, type.create(attrs))
      dispatch(tr)
    }
    return true
  }

/** Removes every formatting mark from the selection. Coach change marks stay. */
export const clearFormatting: Command = (state, dispatch) => {
  const { from, to, empty } = state.selection
  if (empty) return false
  if (dispatch) {
    const tr = state.tr
    for (const name of FORMAT_MARKS) tr.removeMark(from, to, state.schema.marks[name] as MarkType)
    dispatch(tr)
  }
  return true
}

/** Moves list items and paragraphs one level in or out. */
export const indent =
  (delta: 1 | -1): Command =>
  (state, dispatch) => {
    const targets = nodesInSelection(state, ["listItem", "paragraph"]).filter(
      ({ node, pos }) =>
        node.type.name === "listItem" || state.doc.resolve(pos).parent.type.name !== "listItem",
    )
    const moved = targets.filter(({ node }) => {
      const next = (node.attrs.indent as number) + delta
      return next >= 0 && next <= MAX_INDENT
    })
    if (moved.length === 0) return false
    if (dispatch) {
      const tr = state.tr
      for (const { node, pos } of moved) {
        tr.setNodeAttribute(pos, "indent", (node.attrs.indent as number) + delta)
      }
      dispatch(tr)
    }
    return true
  }

/** The list the selection sits in, and which of its items the selection covers. */
function listAround(state: EditorState) {
  const { $from, $to } = state.selection
  const list = findAncestor($from, "list")
  if (!list || findAncestor($to, "list")?.pos !== list.pos) return null
  const first = $from.index(list.depth)
  const last = $to.index(list.depth)
  return { ...list, first, last }
}

/**
 * Replaces items first..last of a list with their paragraphs, splitting the list around them.
 * Returns where the first lifted paragraph starts.
 */
function liftItems(tr: Transaction, list: Found, first: number, last: number): number {
  const items: Node[] = []
  list.node.forEach((item) => items.push(item))
  const before = items.slice(0, first)
  const lifted = items.slice(first, last + 1).map((item) => item.firstChild!)
  const after = items.slice(last + 1)
  const parts: Node[] = []
  if (before.length) parts.push(list.node.copy(Fragment.from(before)))
  parts.push(...lifted)
  if (after.length) {
    parts.push(list.node.type.create({ ...list.node.attrs, id: null }, Fragment.from(after)))
  }
  tr.replaceWith(list.pos, list.pos + list.node.nodeSize, parts)
  return list.pos + (before.length ? parts[0]!.nodeSize : 0)
}

/** Sibling paragraphs the selection covers, when they sit directly in a section, entry or Letter. */
function paragraphRun(state: EditorState) {
  const { $from, $to } = state.selection
  if ($from.parent.type.name !== "paragraph" || $to.parent.type.name !== "paragraph") return null
  const depth = $from.depth - 1
  if ($to.depth - 1 !== depth || $from.node(depth) !== $to.node(depth)) return null
  const parent = $from.node(depth)
  if (parent.type.name === "listItem") return null
  return { parent, depth, first: $from.index(depth), last: $to.index(depth) }
}

/**
 * Turns the selected paragraphs into a list of `style`, switches a list to `style`, or lifts
 * the selected items out when the list already has that style.
 */
export const toggleList =
  (style: ListStyle, attrs: { numbering?: Numbering; strike?: boolean } = {}): Command =>
  (state, dispatch) => {
    const schema = state.schema
    const list = listAround(state)
    if (list) {
      const restyle =
        list.node.attrs.style !== style ||
        (attrs.numbering !== undefined && attrs.numbering !== list.node.attrs.numbering) ||
        (attrs.strike !== undefined && attrs.strike !== list.node.attrs.strike)
      if (!dispatch) return true
      const tr = state.tr
      if (restyle) {
        tr.setNodeMarkup(list.pos, null, { ...list.node.attrs, style, ...attrs })
        list.node.forEach((item, offset) => {
          const checked = style === "check" ? (item.attrs.checked ?? false) : null
          if (checked !== item.attrs.checked) {
            tr.setNodeAttribute(list.pos + 1 + offset, "checked", checked)
          }
        })
      } else {
        liftItems(tr, list, list.first, list.last)
      }
      dispatch(tr.scrollIntoView())
      return true
    }
    const run = paragraphRun(state)
    if (!run) return false
    if (dispatch) {
      const { $from } = state.selection
      const start = $from.posAtIndex(run.first, run.depth)
      const end = $from.posAtIndex(run.last + 1, run.depth)
      const items: Node[] = []
      state.doc.nodesBetween(start, end, (node) => {
        if (node.type.name !== "paragraph") return true
        items.push(
          schema.nodes.listItem!.create(
            { checked: style === "check" ? false : null, indent: node.attrs.indent },
            node.type.create({ ...node.attrs, indent: 0 }, node.content, node.marks),
          ),
        )
        return false
      })
      const listNode = schema.nodes.list!.create(
        { style, numbering: null, strike: true, ...attrs },
        items,
      )
      const tr = state.tr.replaceWith(start, end, listNode)
      tr.setSelection(
        TextSelection.create(
          tr.doc,
          state.selection.from + 2,
          state.selection.to + 2 * items.length,
        ),
      )
      dispatch(tr.scrollIntoView())
    }
    return true
  }

export const setNumbering = (numbering: Numbering) => toggleListTo("numbered", { numbering })
export const setCheckStrike = (strike: boolean) => toggleListTo("check", { strike })

/** Like toggleList, but never lifts: choosing a preset always lands on it. */
function toggleListTo(
  style: ListStyle,
  attrs: { numbering?: Numbering; strike?: boolean },
): Command {
  return (state, dispatch) => {
    const list = listAround(state)
    if (
      list &&
      list.node.attrs.style === style &&
      Object.entries(attrs).every(([k, v]) => list.node.attrs[k] === v)
    ) {
      return true
    }
    return toggleList(style, attrs)(state, dispatch)
  }
}

/** Checks or unchecks the list item at `pos`. */
export const toggleChecked =
  (pos: number): Command =>
  (state, dispatch) => {
    const item = state.doc.nodeAt(pos)
    if (item?.type.name !== "listItem" || item.attrs.checked === null) return false
    dispatch?.(state.tr.setNodeAttribute(pos, "checked", !item.attrs.checked))
    return true
  }

export function designOf(doc: Node): Design {
  const parsed = Design.safeParse(doc.attrs.design)
  return parsed.success ? parsed.data : DEFAULT_DESIGN
}

/** Template, font, size, density and margins change in one document attribute step. */
export const setDesign =
  (change: Partial<Design>): Command =>
  (state, dispatch) => {
    const current = designOf(state.doc)
    const next = { ...current, ...change }
    if (Object.entries(change).every(([k, v]) => current[k as keyof Design] === v)) return false
    dispatch?.(state.tr.setDocAttribute("design", next))
    return true
  }

export const stepSize =
  (direction: 1 | -1): Command =>
  (state, dispatch) => {
    const at = SIZES.indexOf(designOf(state.doc).size)
    const size = SIZES[at + direction]
    return size === undefined ? false : setDesign({ size })(state, dispatch)
  }

/** Fields that hold one line. Enter moves on instead of splitting them. */
const ONE_LINE = new Set(["name", "contact", "sectionTitle", "entryTitle", "entryDate"])

/**
 * Enter. In a list item it starts the next item, or leaves the list from an empty one. In a
 * one-line field it moves to the next field, making a paragraph where the section or entry
 * has none yet. Elsewhere it splits the paragraph.
 */
export const enter: Command = (state, dispatch) => {
  const { $from, empty } = state.selection
  const parent = $from.parent
  if (ONE_LINE.has(parent.type.name)) return enterField(state, dispatch)
  const item = findAncestor($from, "listItem")
  if (!item) return splitBlock(state, dispatch)
  const list = findAncestor($from, "list")!
  if (empty && parent.content.size === 0) {
    const index = $from.index(list.depth)
    if (dispatch) {
      const tr = state.tr
      const start = liftItems(tr, list, index, index)
      dispatch(tr.setSelection(TextSelection.create(tr.doc, start + 1)).scrollIntoView())
    }
    return true
  }
  if (dispatch) {
    const tr = state.tr.deleteSelection()
    const pos = tr.selection.from
    const $pos = tr.doc.resolve(pos)
    const para = $pos.parent
    const atEnd = $pos.parentOffset === para.content.size
    tr.split(pos, 2, [
      {
        type: item.node.type,
        attrs: {
          ...item.node.attrs,
          id: null,
          checked: item.node.attrs.checked === null ? null : false,
        },
      },
      {
        type: para.type,
        attrs: { ...para.attrs, id: null, ...(atEnd ? { style: "normal" } : {}) },
      },
    ])
    dispatch(tr.scrollIntoView())
  }
  return true
}

function enterField(state: EditorState, dispatch?: (tr: Transaction) => void): boolean {
  const { $from } = state.selection
  const field = $from.parent.type.name
  const container = $from.node($from.depth - 1)
  const after = $from.after()
  const opensBody = field === "sectionTitle" || field === "entryDate"
  const next = container.maybeChild($from.index($from.depth - 1) + 1)
  if (opensBody && next?.type.name !== "paragraph" && next?.type.name !== "list") {
    if (dispatch) {
      const tr = state.tr.insert(after, state.schema.nodes.paragraph!.create())
      dispatch(tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView())
    }
    return true
  }
  const target = TextSelection.findFrom(state.doc.resolve(after), 1, true)
  if (dispatch && target) dispatch(state.tr.setSelection(target).scrollIntoView())
  return true
}
