import { Fragment, type Mark, type Node, type Schema } from "prosemirror-model"
import { Transform } from "prosemirror-transform"
import { z } from "zod"
import { type Result, err, ok } from "../result.ts"
import { isNfc } from "../text.ts"
import { CONTAINER_TYPES, type NewBlockId, TEXT_BLOCK_TYPES } from "./ids.ts"
import type { PaperDocJson } from "./json.ts"
import { CHANGE_MARKS, PARAGRAPH_STYLES, schemaFor } from "./schema.ts"
import type { PaperKind } from "./templates.ts"

/**
 * The Coach's four edits to a Paper. Each names its Paper and blocks by id, and the ones that
 * remove or rewrite text carry `expect`, the block's text in the kept view as `read_paper` showed it.
 */
const PaperRef = z.string().max(64)
const BlockRef = z.string().min(1).max(64)

/** A block the Coach adds. Flat on purpose: never recursive, so strict tool use accepts it. */
export const NewBlock = z.strictObject({
  kind: z.enum(["paragraph", "listItem"]),
  style: z.enum(PARAGRAPH_STYLES),
  text: z.string().min(1).max(600),
})
export type NewBlock = z.infer<typeof NewBlock>

export const COACH_OP_INPUTS = {
  replace_text: z.strictObject({
    paperId: PaperRef,
    blockId: BlockRef,
    expect: z.string().max(2000),
    replace: z.string().min(1).max(2000),
  }),
  insert_block: z.strictObject({ paperId: PaperRef, after: BlockRef, block: NewBlock }),
  delete_block: z.strictObject({
    paperId: PaperRef,
    target: BlockRef,
    expect: z.string().max(4000),
  }),
  move_block: z.strictObject({ paperId: PaperRef, target: BlockRef, after: BlockRef }),
} as const

export type CoachOpName = keyof typeof COACH_OP_INPUTS
export const COACH_OP_NAMES = Object.keys(COACH_OP_INPUTS) as CoachOpName[]

export type CoachOp = {
  [K in CoachOpName]: { readonly op: K } & z.infer<(typeof COACH_OP_INPUTS)[K]>
}[CoachOpName]

/** The `suggest` attribute on a block the Coach inserted, deleted or moved. */
export const Suggest = z.strictObject({
  kind: z.enum(["insert", "delete", "move"]),
  changeId: z.string(),
  runId: z.string(),
  /** Where a moved block came from, so Undo can put it back. */
  fromParent: z.string().nullable().optional(),
  fromNext: z.string().nullable().optional(),
})
export type Suggest = z.infer<typeof Suggest>

export type ChangeKind = "text" | Suggest["kind"]

export type PendingChange = {
  readonly changeId: string
  readonly runId: string
  readonly kind: ChangeKind
  /** The block the change sits in or on. */
  readonly blockId: string
}

export type OpRefusal =
  | { readonly code: "no_such_block"; readonly id: string }
  | { readonly code: "out_of_date"; readonly current: string }
  | { readonly code: "pending_change"; readonly changeId: string }
  | { readonly code: "schema"; readonly message: string }
  | { readonly code: "not_nfc" }
  | { readonly code: "noop" }

export type OpContext = {
  readonly changeId: string
  readonly runId: string
  /** Ids for blocks the op creates, derived from the change id by the server. */
  readonly newId: NewBlockId
}

export type AppliedOp = {
  readonly tr: Transform
  /** Every block id the op touched, for the typing hold. */
  readonly named: readonly string[]
  /** Earlier changes of the same run this op took the place of. */
  readonly replaced: readonly string[]
}

const isChangeMark = (mark: Mark) => (CHANGE_MARKS as readonly string[]).includes(mark.type.name)
const suggestOf = (node: Node): Suggest | null => (node.attrs.suggest as Suggest | null) ?? null
const isText = (type: string) => (TEXT_BLOCK_TYPES as readonly string[]).includes(type)
const isContainer = (type: string) => (CONTAINER_TYPES as readonly string[]).includes(type)

type Located = {
  readonly node: Node
  readonly pos: number
  readonly parent: Node
  readonly index: number
}

/** Every id-carrying block by id. */
export function indexBlocks(doc: Node): Map<string, Located> {
  const blocks = new Map<string, Located>()
  doc.descendants((node, pos, parent, index) => {
    const id = node.attrs.id as string | null | undefined
    if (id && parent && !blocks.has(id)) blocks.set(id, { node, pos, parent, index })
    return !node.isTextblock
  })
  return blocks
}

/** A block a move, delete or insert may name: a container, or a paragraph outside a list item. */
function isBlockTarget(at: Located): boolean {
  const type = at.node.type.name
  if (type === "header") return false
  return isContainer(type) || (type === "paragraph" && at.parent.type.name !== "listItem")
}

/** Text of a block with pending insertions left out and pending deletions kept: the kept view. */
export function keptText(node: Node): string {
  const parts: string[] = []
  const walk = (n: Node) => {
    if (suggestOf(n)?.kind === "insert") return
    if (n.isTextblock) {
      let text = ""
      n.forEach((child) => {
        if (child.isText && !child.marks.some((m) => m.type.name === "insertion"))
          text += child.text
      })
      parts.push(text)
      return
    }
    n.forEach(walk)
  }
  walk(node)
  return parts.join("\n")
}

/** Text of a block as it reads once every pending change in it is kept. */
export function changedText(node: Node): string {
  const parts: string[] = []
  const walk = (n: Node) => {
    if (suggestOf(n)?.kind === "delete") return
    if (n.isTextblock) {
      let text = ""
      n.forEach((child) => {
        if (child.isText && !child.marks.some((m) => m.type.name === "deletion")) text += child.text
      })
      parts.push(text)
      return
    }
    n.forEach(walk)
  }
  walk(node)
  return parts.join("\n")
}

/** Every pending change, once each, in document order. */
export function pendingChanges(doc: Node): PendingChange[] {
  const found = new Map<string, PendingChange>()
  doc.descendants((node, _pos, parent) => {
    const suggest = suggestOf(node)
    if (suggest && !found.has(suggest.changeId)) {
      found.set(suggest.changeId, {
        changeId: suggest.changeId,
        runId: suggest.runId,
        kind: suggest.kind,
        blockId: node.attrs.id as string,
      })
    }
    if (node.isText) {
      for (const mark of node.marks.filter(isChangeMark)) {
        const changeId = mark.attrs.changeId as string
        if (!found.has(changeId)) {
          found.set(changeId, {
            changeId,
            runId: mark.attrs.runId as string,
            kind: "text",
            blockId: (parent?.attrs.id as string) ?? "",
          })
        }
      }
    }
    return true
  })
  return [...found.values()]
}

function pendingInside(node: Node): PendingChange[] {
  const found: PendingChange[] = []
  const visit = (n: Node, parent: Node | null) => {
    const suggest = suggestOf(n)
    if (suggest) {
      const { changeId, runId, kind } = suggest
      found.push({ changeId, runId, kind, blockId: n.attrs.id as string })
    }
    if (n.isText) {
      for (const mark of n.marks.filter(isChangeMark)) {
        found.push({
          changeId: mark.attrs.changeId as string,
          runId: mark.attrs.runId as string,
          kind: "text",
          blockId: (parent?.attrs.id as string) ?? "",
        })
      }
    }
  }
  visit(node, null)
  node.descendants((child, _pos, parent) => {
    visit(child, parent)
    return true
  })
  return found
}

/** A pending block change on the block or any block that holds it. */
function pendingAround(doc: Node, at: Located): Suggest | null {
  const $pos = doc.resolve(at.pos)
  for (let depth = 0; depth <= $pos.depth; depth++) {
    const suggest = suggestOf($pos.node(depth))
    if (suggest) return suggest
  }
  return suggestOf(at.node)
}

/** At most one pending structural change per parent, since undoing two in one list is order dependent. */
function pendingSibling(parent: Node, except?: Node): Suggest | null {
  let found: Suggest | null = null
  parent.forEach((child) => {
    if (child !== except && !found) found = suggestOf(child)
  })
  return found
}

const tokens = (text: string) => text.match(/\s+|\S+/gu) ?? []

type Hunk = { from: number; to: number; text: string }

/** Word-level difference of `a` and `b` as replacements on `a`, by offset. */
export function diffWords(a: string, b: string): Hunk[] {
  const A = tokens(a)
  const B = tokens(b)
  const n = A.length
  const m = B.length
  const lcs = Array.from({ length: n + 1 }, () => new Int32Array(m + 1))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i]![j] =
        A[i] === B[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!)
    }
  }
  const hunks: Hunk[] = []
  let i = 0
  let j = 0
  let offset = 0
  let current: Hunk | null = null
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) {
      if (current) hunks.push(current)
      current = null
      offset += A[i]!.length
      i++
      j++
    } else if (j < m && (i === n || lcs[i]![j + 1]! >= lcs[i + 1]![j]!)) {
      current ??= { from: offset, to: offset, text: "" }
      current.text += B[j]
      j++
    } else {
      current ??= { from: offset, to: offset, text: "" }
      current.to += A[i]!.length
      offset += A[i]!.length
      i++
    }
  }
  if (current) hunks.push(current)
  return mergeAcrossSpaces(a, hunks)
}

/**
 * Joins two hunks when only spaces kept apart, so a rewritten phrase reads as one struck phrase
 * and one new phrase instead of alternating words.
 */
function mergeAcrossSpaces(a: string, hunks: Hunk[]): Hunk[] {
  const merged: Hunk[] = []
  for (const hunk of hunks) {
    const last = merged.at(-1)
    const gap = last ? a.slice(last.to, hunk.from) : ""
    if (last && gap.length > 0 && /^\s+$/u.test(gap)) {
      merged[merged.length - 1] = {
        from: last.from,
        to: hunk.to,
        text: last.text + gap + hunk.text,
      }
    } else merged.push({ ...hunk })
  }
  return merged
}

const refuse = (refusal: OpRefusal) => err(refusal)

function changeMark(schema: Schema, name: "insertion" | "deletion", ctx: OpContext): Mark {
  return schema.marks[name]!.create({ changeId: ctx.changeId, runId: ctx.runId })
}

function replaceText(
  doc: Node,
  op: Extract<CoachOp, { op: "replace_text" }>,
  ctx: OpContext,
): Result<AppliedOp, OpRefusal> {
  const at = indexBlocks(doc).get(op.blockId)
  if (!at || !isText(at.node.type.name)) return refuse({ code: "no_such_block", id: op.blockId })
  if (!isNfc(op.replace) || !isNfc(op.expect)) return refuse({ code: "not_nfc" })
  if (op.replace.includes("\n")) return refuse({ code: "schema", message: "One line per block." })
  const around = pendingAround(doc, at)
  if (around) return refuse({ code: "pending_change", changeId: around.changeId })
  const inside = pendingInside(at.node)
  const other = inside.find((p) => p.runId !== ctx.runId)
  if (other) return refuse({ code: "pending_change", changeId: other.changeId })
  const current = keptText(at.node)
  if (current !== op.expect) return refuse({ code: "out_of_date", current })

  const tr = new Transform(doc)
  const replaced = [...new Set(inside.map((p) => p.changeId))]
  for (const changeId of replaced) revertTextChange(tr, changeId)
  const from = tr.mapping.map(at.pos)
  const block = tr.doc.nodeAt(from)!
  const hunks = diffWords(keptText(block), op.replace)
  if (hunks.length === 0) return refuse({ code: "noop" })
  const schema = doc.type.schema
  const start = from + 1
  for (const hunk of [...hunks].reverse()) {
    const a = start + hunk.from
    const b = start + hunk.to
    const $a = tr.doc.resolve(a)
    const inherited = ($a.nodeAfter ?? $a.nodeBefore)?.marks.filter((m) => !isChangeMark(m)) ?? []
    if (b > a) tr.addMark(a, b, changeMark(schema, "deletion", ctx))
    if (hunk.text) {
      const marks = [...inherited, changeMark(schema, "insertion", ctx)].filter((m) =>
        block.type.allowsMarkType(m.type),
      )
      tr.insert(b, schema.text(hunk.text, marks))
    }
  }
  const written = tr.doc.nodeAt(tr.mapping.map(at.pos))!
  if (keptText(written) !== op.expect || changedText(written) !== op.replace) {
    return refuse({ code: "schema", message: "This block cannot show the change." })
  }
  return ok({ tr, named: [op.blockId], replaced })
}

function insertBlock(
  doc: Node,
  op: Extract<CoachOp, { op: "insert_block" }>,
  ctx: OpContext,
): Result<AppliedOp, OpRefusal> {
  const at = indexBlocks(doc).get(op.after)
  if (!at || !isBlockTarget(at)) return refuse({ code: "no_such_block", id: op.after })
  if (!isNfc(op.block.text)) return refuse({ code: "not_nfc" })
  const around = pendingAround(doc, at) ?? pendingSibling(at.parent)
  if (around) return refuse({ code: "pending_change", changeId: around.changeId })
  const schema = doc.type.schema
  const suggest: Suggest = { kind: "insert", changeId: ctx.changeId, runId: ctx.runId }
  const content = Fragment.from(schema.text(op.block.text))
  const paragraph = (attrs: Record<string, unknown>) =>
    schema.nodes.paragraph!.create({ id: ctx.newId(), style: op.block.style, ...attrs }, content)
  const node =
    op.block.kind === "listItem"
      ? schema.nodes.listItem!.create({ id: ctx.newId(), suggest }, paragraph({}))
      : paragraph({ suggest })
  if (!at.parent.canReplaceWith(at.index + 1, at.index + 1, node.type)) {
    return refuse({ code: "schema", message: `A ${op.block.kind} cannot go there.` })
  }
  const tr = new Transform(doc)
  tr.insert(at.pos + at.node.nodeSize, node)
  return ok({ tr, named: [op.after, node.attrs.id as string], replaced: [] })
}

/** A list keeps one item that no pending change will remove. */
function leavesListItem(parent: Node, node: Node): boolean {
  if (node.type.name !== "listItem") return true
  let stable = 0
  parent.forEach((child) => {
    if (child !== node && !suggestOf(child)) stable++
  })
  return stable > 0
}

function deleteBlock(
  doc: Node,
  op: Extract<CoachOp, { op: "delete_block" }>,
  ctx: OpContext,
): Result<AppliedOp, OpRefusal> {
  const at = indexBlocks(doc).get(op.target)
  if (!at || !isBlockTarget(at)) return refuse({ code: "no_such_block", id: op.target })
  const pending =
    pendingAround(doc, at) ?? pendingInside(at.node)[0] ?? pendingSibling(at.parent, at.node)
  if (pending) return refuse({ code: "pending_change", changeId: pending.changeId })
  const current = keptText(at.node)
  if (current !== op.expect) return refuse({ code: "out_of_date", current })
  if (!leavesListItem(at.parent, at.node)) {
    return refuse({ code: "schema", message: "A list keeps at least one item." })
  }
  const tr = new Transform(doc)
  tr.setNodeAttribute(at.pos, "suggest", {
    kind: "delete",
    changeId: ctx.changeId,
    runId: ctx.runId,
  } satisfies Suggest)
  return ok({ tr, named: [op.target], replaced: [] })
}

function moveBlock(
  doc: Node,
  op: Extract<CoachOp, { op: "move_block" }>,
  ctx: OpContext,
): Result<AppliedOp, OpRefusal> {
  const blocks = indexBlocks(doc)
  const at = blocks.get(op.target)
  const anchor = blocks.get(op.after)
  if (!at || !isBlockTarget(at)) return refuse({ code: "no_such_block", id: op.target })
  if (!anchor || !isBlockTarget(anchor)) return refuse({ code: "no_such_block", id: op.after })
  const end = at.pos + at.node.nodeSize
  if (anchor.pos >= at.pos && anchor.pos < end) {
    return refuse({ code: "schema", message: "A block cannot move into itself." })
  }
  const pending =
    pendingAround(doc, at) ??
    pendingInside(at.node)[0] ??
    pendingAround(doc, anchor) ??
    pendingSibling(at.parent, at.node) ??
    pendingSibling(anchor.parent)
  if (pending) return refuse({ code: "pending_change", changeId: pending.changeId })
  const same = at.parent === anchor.parent
  if (same && anchor.index + 1 === at.index) return refuse({ code: "noop" })
  if (!anchor.parent.canReplaceWith(anchor.index + 1, anchor.index + 1, at.node.type)) {
    return refuse({ code: "schema", message: "That block cannot go there." })
  }
  if (!same && !leavesListItem(at.parent, at.node)) {
    return refuse({ code: "schema", message: "A list keeps at least one item." })
  }
  const next = at.index + 1 < at.parent.childCount ? at.parent.child(at.index + 1) : null
  const suggest: Suggest = {
    kind: "move",
    changeId: ctx.changeId,
    runId: ctx.runId,
    fromParent: (at.parent.attrs.id as string | undefined) ?? null,
    fromNext: (next?.attrs.id as string | undefined) ?? null,
  }
  const moved = at.node.type.create({ ...at.node.attrs, suggest }, at.node.content, at.node.marks)
  const tr = new Transform(doc)
  const anchorEnd = anchor.pos + anchor.node.nodeSize
  tr.delete(at.pos, end)
  tr.insert(tr.mapping.map(anchorEnd), moved)
  return ok({ tr, named: [op.target, op.after], replaced: [] })
}

/** Writes one Coach op as a pending change, or says why not. Pure: the step log stores the steps. */
export function applyCoachOp(doc: Node, op: CoachOp, ctx: OpContext): Result<AppliedOp, OpRefusal> {
  let applied: Result<AppliedOp, OpRefusal>
  try {
    switch (op.op) {
      case "replace_text":
        applied = replaceText(doc, op, ctx)
        break
      case "insert_block":
        applied = insertBlock(doc, op, ctx)
        break
      case "delete_block":
        applied = deleteBlock(doc, op, ctx)
        break
      case "move_block":
        applied = moveBlock(doc, op, ctx)
        break
    }
    if (applied.ok) applied.value.tr.doc.check()
  } catch (error) {
    return refuse({ code: "schema", message: error instanceof Error ? error.message : "schema" })
  }
  return applied
}

/** Removes the change's marked text on one side and the marks on the other. */
function resolveTextChange(tr: Transform, changeId: string, mode: "keep" | "undo"): boolean {
  const drop = mode === "keep" ? "deletion" : "insertion"
  const ranges: { from: number; to: number; mark: Mark; remove: boolean }[] = []
  tr.doc.descendants((node, pos) => {
    if (!node.isText) return true
    for (const mark of node.marks) {
      if (isChangeMark(mark) && mark.attrs.changeId === changeId) {
        ranges.push({
          from: pos,
          to: pos + node.nodeSize,
          mark,
          remove: mark.type.name === drop,
        })
      }
    }
    return false
  })
  if (ranges.length === 0) return false
  for (const range of [...ranges].reverse()) {
    if (range.remove) tr.delete(range.from, range.to)
    else tr.removeMark(range.from, range.to, range.mark)
  }
  return true
}

function revertTextChange(tr: Transform, changeId: string): boolean {
  return resolveTextChange(tr, changeId, "undo")
}

/**
 * Keeps or undoes one pending change. A change that is no longer in the document was already
 * kept or undone, which the caller reports as `already_resolved`.
 */
export function resolveChange(
  doc: Node,
  changeId: string,
  mode: "keep" | "undo",
): Result<Transform, "already_resolved" | "schema"> {
  const tr = new Transform(doc)
  let block: { node: Node; pos: number } | null = null
  doc.descendants((node, pos) => {
    if (!block && suggestOf(node)?.changeId === changeId) block = { node, pos }
    return !block && !node.isTextblock
  })
  try {
    if (!block) {
      if (!resolveTextChange(tr, changeId, mode)) return err("already_resolved")
      tr.doc.check()
      return ok(tr)
    }
    const { node, pos } = block as { node: Node; pos: number }
    const suggest = suggestOf(node)!
    const remove =
      (suggest.kind === "insert" && mode === "undo") ||
      (suggest.kind === "delete" && mode === "keep")
    if (remove) {
      tr.delete(pos, pos + node.nodeSize)
    } else if (suggest.kind === "move" && mode === "undo") {
      const restored = node.type.create({ ...node.attrs, suggest: null }, node.content, node.marks)
      const blocks = indexBlocks(doc)
      const next = suggest.fromNext ? blocks.get(suggest.fromNext) : undefined
      const parent = suggest.fromParent ? blocks.get(suggest.fromParent) : undefined
      let at: number | null = null
      if (next && (next.parent.attrs.id ?? null) === (suggest.fromParent ?? null)) at = next.pos
      else if (parent) at = parent.pos + parent.node.nodeSize - 1
      else if (!suggest.fromParent) at = doc.content.size
      if (at === null) return err("schema")
      tr.delete(pos, pos + node.nodeSize)
      tr.insert(tr.mapping.map(at), restored)
    } else {
      tr.setNodeAttribute(pos, "suggest", null)
    }
    tr.doc.check()
    return ok(tr)
  } catch {
    return err("schema")
  }
}

/** The document with every pending change undone: what print, export and the fit verdict use. */
export function keptView(doc: Node): Node {
  let current = doc
  for (const change of pendingChanges(doc)) {
    const undone = resolveChange(current, change.changeId, "undo")
    if (undone.ok) current = undone.value.doc
  }
  return current
}

/** `keptView` for stored JSON. */
export function keptJson(kind: PaperKind, json: PaperDocJson): PaperDocJson {
  return keptView(schemaFor(kind).nodeFromJSON(json)).toJSON() as PaperDocJson
}
