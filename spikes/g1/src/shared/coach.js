import { EditorState } from '@tiptap/pm/state'
import { Transform } from '@tiptap/pm/transform'
import { Fragment } from '@tiptap/pm/model'
import { applySuggestion, revertSuggestion } from '@handlewithcare/prosemirror-suggest-changes'
import { TEXT_BLOCK_TYPES, CONTAINER_TYPES, ID_TYPES } from './schema.js'

const SUGGEST_MARKS = new Set(['insertion', 'deletion', 'modification'])
const isSuggestMark = (m) => SUGGEST_MARKS.has(m.type.name)

export const isNfc = (s) => s === s.normalize('NFC')

export function keptText(node) {
  const parts = []
  const walk = (n) => {
    if (n.attrs?.suggest?.kind === 'delete') return
    if (n.isTextblock) {
      let s = ''
      n.forEach((c) => {
        if (c.isText && !c.marks.some((m) => m.type.name === 'deletion')) s += c.text
      })
      parts.push(s)
      return
    }
    n.forEach(walk)
  }
  walk(node)
  return parts.join('\n')
}

export function baseText(node) {
  const parts = []
  const walk = (n) => {
    if (n.attrs?.suggest?.kind === 'insert') return
    if (n.isTextblock) {
      let s = ''
      n.forEach((c) => {
        if (c.isText && !c.marks.some((m) => m.type.name === 'insertion')) s += c.text
      })
      parts.push(s)
      return
    }
    n.forEach(walk)
  }
  walk(node)
  return parts.join('\n')
}

export function indexDoc(doc) {
  const map = new Map()
  doc.descendants((node, pos, parent) => {
    const id = node.attrs?.id
    if (!id || !ID_TYPES.includes(node.type.name)) return true
    if (map.has(id)) throw new Error(`duplicate block id ${id}`)
    map.set(id, { node, pos, parentId: parent?.attrs?.id ?? null, parent })
    return true
  })
  return map
}

export const isBlockTarget = (entry) =>
  CONTAINER_TYPES.includes(entry.node.type.name) ||
  (entry.node.type.name === 'paragraph' && entry.parent?.type.name !== 'listItem')

function ancestorsOf(doc, pos) {
  const $p = doc.resolve(pos)
  const out = []
  for (let d = 0; d <= $p.depth; d++) out.push($p.node(d))
  return out
}

export function pendingIn(node) {
  const found = []
  const visit = (n) => {
    if (n.attrs?.suggest) found.push({ changeId: n.attrs.suggest.changeId, runId: n.attrs.suggest.runId, kind: n.attrs.suggest.kind })
    if (n.isText) {
      for (const m of n.marks) {
        if (isSuggestMark(m)) found.push({ changeId: m.attrs.id, runId: m.attrs.runId, kind: m.type.name })
      }
    }
  }
  visit(node)
  node.descendants((n) => {
    visit(n)
    return true
  })
  return found
}

export function pendingChanges(doc) {
  const byId = new Map()
  doc.descendants((node, pos, parent) => {
    if (node.attrs?.suggest) {
      const s = node.attrs.suggest
      byId.set(s.changeId, { changeId: s.changeId, runId: s.runId, kind: s.kind, blockId: node.attrs.id })
    }
    if (node.isText) {
      for (const m of node.marks) {
        if (isSuggestMark(m) && !byId.has(m.attrs.id)) {
          byId.set(m.attrs.id, { changeId: m.attrs.id, runId: m.attrs.runId, kind: 'text', blockId: parent.attrs.id })
        }
      }
    }
    return true
  })
  return [...byId.values()]
}

const tokens = (s) => s.match(/\s+|\S+/g) ?? []

export function diffHunks(a, b) {
  const A = tokens(a)
  const B = tokens(b)
  const n = A.length
  const m = B.length
  const L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
    }
  }
  const hunks = []
  let i = 0
  let j = 0
  let off = 0
  let cur = null
  const flush = () => {
    if (cur) hunks.push(cur)
    cur = null
  }
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) {
      flush()
      off += A[i].length
      i++
      j++
    } else if (j < m && (i === n || L[i][j + 1] >= L[i + 1][j])) {
      cur ??= { from: off, to: off, text: '' }
      cur.text += B[j]
      j++
    } else {
      cur ??= { from: off, to: off, text: '' }
      cur.to += A[i].length
      off += A[i].length
      i++
    }
  }
  flush()
  return hunks
}

function runLibrary(tr, command) {
  const state = EditorState.create({ doc: tr.doc })
  let produced = null
  const ok = command(state, (t) => {
    produced = t
  })
  if (!ok || !produced) return false
  for (const step of produced.steps) tr.step(step)
  return produced.steps.length > 0
}

const refuse = (reason, extra = {}) => ({ ok: false, reason, ...extra })

function nonStableSiblings(parent, node) {
  let stable = 0
  parent.forEach((c) => {
    if (c !== node && !c.attrs?.suggest) stable++
  })
  return stable
}

function checkNoPending(doc, entry, runId, { allowSameRunText = false } = {}) {
  for (const a of ancestorsOf(doc, entry.pos)) {
    if (a.attrs?.suggest) return refuse('pending_change', { with: a.attrs.suggest.changeId })
  }
  const inside = pendingIn(entry.node)
  if (inside.length) {
    if (allowSameRunText && inside.every((p) => p.runId === runId && !['insert', 'delete', 'move'].includes(p.kind))) return null
    return refuse('pending_change', { with: inside[0].changeId })
  }
  return null
}

function markFor(schema, name, changeId, runId) {
  return schema.marks[name].create({ id: changeId, runId })
}

function opReplaceText(doc, op, ctx) {
  const { schema, changeId, runId } = ctx
  const idx = indexDoc(doc)
  const entry = idx.get(op.blockId)
  if (!entry) return refuse('no_such_block')
  if (!TEXT_BLOCK_TYPES.includes(entry.node.type.name)) return refuse('schema')
  if (!isNfc(op.replace)) return refuse('not_nfc')
  const pend = checkNoPending(doc, entry, runId, { allowSameRunText: true })
  if (pend) return pend
  const current = keptText(entry.node)
  if (current !== op.expect) return refuse('out_of_date', { current })
  const tr = new Transform(doc)
  let from = entry.pos
  const sameRunText = pendingIn(entry.node).length > 0
  if (sameRunText) {
    const ids = [...new Set(pendingIn(entry.node).map((p) => p.changeId))]
    for (const id of ids) runLibrary(tr, revertSuggestion(id))
    from = tr.mapping.map(entry.pos)
  }
  const block = tr.doc.nodeAt(from)
  const base = baseText(block)
  const hunks = diffHunks(base, op.replace)
  if (!hunks.length) return refuse('noop')
  const start = from + 1
  for (const h of [...hunks].reverse()) {
    const a = start + h.from
    const b = start + h.to
    const $a = tr.doc.resolve(a)
    const inherited = ($a.nodeAfter ?? $a.nodeBefore)?.marks.filter((m) => !isSuggestMark(m)) ?? []
    if (h.to > h.from) tr.addMark(a, b, markFor(schema, 'deletion', changeId, runId))
    if (h.text) tr.insert(b, schema.text(h.text, [...inherited, markFor(schema, 'insertion', changeId, runId)]))
  }
  const written = tr.doc.nodeAt(tr.mapping.map(from))
  if (baseText(written) !== baseText(block) || keptText(written) !== op.replace) return refuse('schema', { detail: 'marks not representable in this block' })
  return { ok: true, tr, changeId, named: [op.blockId] }
}

function opInsertBlock(doc, op, ctx) {
  const { schema, changeId, runId, genId } = ctx
  const idx = indexDoc(doc)
  const entry = idx.get(op.after)
  if (!entry || !isBlockTarget(entry)) return refuse('no_such_block')
  const { kind, text = '', style } = op.block
  if (!isNfc(text)) return refuse('not_nfc')
  for (const a of ancestorsOf(doc, entry.pos)) if (a.attrs?.suggest) return refuse('pending_change', { with: a.attrs.suggest.changeId })
  if (entry.node.attrs.suggest) return refuse('pending_change', { with: entry.node.attrs.suggest.changeId })
  const suggest = { kind: 'insert', changeId, runId }
  const content = text ? Fragment.from(schema.text(text)) : Fragment.empty
  let node
  if (kind === 'listItem') {
    node = schema.nodes.listItem.create({ id: genId(), suggest }, schema.nodes.paragraph.create({ id: genId() }, content))
  } else if (kind === 'paragraph') {
    node = schema.nodes.paragraph.create({ id: genId(), suggest, style: style ?? 'normal' }, content)
  } else {
    return refuse('schema')
  }
  const parent = entry.parent
  const index = parent.childCount ? indexOfChild(parent, entry.node) + 1 : 0
  if (!parent.canReplaceWith(index, index, node.type)) return refuse('schema')
  const tr = new Transform(doc)
  tr.insert(entry.pos + entry.node.nodeSize, node)
  return { ok: true, tr, changeId, named: [op.after, node.attrs.id], newBlockId: node.attrs.id }
}

function indexOfChild(parent, child) {
  let found = -1
  parent.forEach((c, _o, i) => {
    if (c === child) found = i
  })
  return found
}

function opDeleteBlock(doc, op, ctx) {
  const { changeId, runId } = ctx
  const idx = indexDoc(doc)
  const entry = idx.get(op.target)
  if (!entry || !isBlockTarget(entry)) return refuse('no_such_block')
  const pend = checkNoPending(doc, entry, runId)
  if (pend) return pend
  const current = keptText(entry.node)
  if (current !== op.expect) return refuse('out_of_date', { current })
  if (entry.node.type.name === 'listItem' && nonStableSiblings(entry.parent, entry.node) < 1) return refuse('schema')
  const tr = new Transform(doc)
  tr.setNodeAttribute(entry.pos, 'suggest', { kind: 'delete', changeId, runId })
  return { ok: true, tr, changeId, named: [op.target] }
}

function opMoveBlock(doc, op, ctx) {
  const { changeId, runId } = ctx
  const idx = indexDoc(doc)
  const entry = idx.get(op.target)
  const anchor = idx.get(op.after)
  if (!entry || !anchor || !isBlockTarget(entry) || !isBlockTarget(anchor)) return refuse('no_such_block')
  if (entry === anchor) return refuse('schema')
  const pend = checkNoPending(doc, entry, runId)
  if (pend) return pend
  for (const a of ancestorsOf(doc, anchor.pos)) if (a.attrs?.suggest) return refuse('pending_change', { with: a.attrs.suggest.changeId })
  if (anchor.node.attrs.suggest) return refuse('pending_change', { with: anchor.node.attrs.suggest.changeId })
  const entryEnd = entry.pos + entry.node.nodeSize
  if (anchor.pos >= entry.pos && anchor.pos < entryEnd) return refuse('schema')
  const destParent = anchor.parent
  const destIndex = indexOfChild(destParent, anchor.node) + 1
  if (!destParent.canReplaceWith(destIndex, destIndex, entry.node.type)) return refuse('schema')
  const sameParent = entry.parent === destParent
  if (sameParent && indexOfChild(destParent, entry.node) === destIndex) return refuse('noop')
  if (entry.node.type.name === 'listItem' && !sameParent && nonStableSiblings(entry.parent, entry.node) < 1) return refuse('schema')
  const srcIndex = indexOfChild(entry.parent, entry.node)
  const next = srcIndex + 1 < entry.parent.childCount ? entry.parent.child(srcIndex + 1) : null
  const suggest = { kind: 'move', changeId, runId, fromParent: entry.parentId, fromNext: next?.attrs?.id ?? null }
  const moved = entry.node.type.create({ ...entry.node.attrs, suggest }, entry.node.content, entry.node.marks)
  const tr = new Transform(doc)
  const anchorEnd = anchor.pos + anchor.node.nodeSize
  tr.delete(entry.pos, entryEnd)
  tr.insert(tr.mapping.map(anchorEnd), moved)
  return { ok: true, tr, changeId, named: [op.target, op.after] }
}

export function applyOp(doc, op, ctx) {
  switch (op.op) {
    case 'replace_text':
      return opReplaceText(doc, op, ctx)
    case 'insert_block':
      return opInsertBlock(doc, op, ctx)
    case 'delete_block':
      return opDeleteBlock(doc, op, ctx)
    case 'move_block':
      return opMoveBlock(doc, op, ctx)
    default:
      return refuse('schema')
  }
}

function findSuggestNode(doc, changeId) {
  let hit = null
  doc.descendants((node, pos) => {
    if (node.attrs?.suggest?.changeId === changeId) hit = { node, pos }
    return true
  })
  return hit
}

export function resolveChange(doc, changeId, mode) {
  const tr = new Transform(doc)
  const block = findSuggestNode(doc, changeId)
  if (block) {
    const { node, pos } = block
    const kind = node.attrs.suggest.kind
    const remove = (kind === 'insert' && mode === 'revert') || (kind === 'delete' && mode === 'keep')
    if (remove) {
      tr.delete(pos, pos + node.nodeSize)
    } else if (kind === 'move' && mode === 'revert') {
      const { fromParent, fromNext } = node.attrs.suggest
      const restored = node.type.create({ ...node.attrs, suggest: null }, node.content, node.marks)
      const idx = indexDoc(doc)
      const next = fromNext ? idx.get(fromNext) : null
      const dest = fromParent ? idx.get(fromParent) : null
      let at = null
      if (next && next.parentId === fromParent) at = next.pos
      else if (dest) at = dest.pos + dest.node.nodeSize - 1
      else if (!fromParent) at = doc.content.size
      if (at === null) return refuse('schema')
      tr.delete(pos, pos + node.nodeSize)
      tr.insert(tr.mapping.map(at), restored)
    } else {
      tr.setNodeAttribute(pos, 'suggest', null)
    }
    return { ok: true, tr }
  }
  const run = mode === 'keep' ? applySuggestion(changeId) : revertSuggestion(changeId)
  if (!runLibrary(tr, run)) return refuse('already_resolved')
  return { ok: true, tr }
}

export function changeIdsOfRun(doc, runId) {
  return pendingChanges(doc).filter((c) => c.runId === runId).map((c) => c.changeId)
}

export function docIsNfc(doc) {
  let ok = true
  doc.descendants((n) => {
    if (n.isText && !isNfc(n.text)) ok = false
    return ok
  })
  return ok
}

export function countChangeMarks(doc) {
  let n = 0
  doc.descendants((node) => {
    if (node.attrs?.suggest) n++
    if (node.isText) for (const m of node.marks) if (isSuggestMark(m)) n++
    return true
  })
  return n
}

