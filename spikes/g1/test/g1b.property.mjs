import { writeFileSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { EditorState } from '@tiptap/pm/state'
import { history, undo, closeHistory } from '@tiptap/pm/history'
import { collab } from 'prosemirror-collab'
import { Schema } from '@tiptap/pm/model'
import { addSuggestionMarks, revertSuggestion } from '@handlewithcare/prosemirror-suggest-changes'
import { schema } from '../src/shared/schema.js'
import { Authority } from '../src/shared/authority.js'
import { SyncClient } from '../src/shared/client.js'
import { createBlockIdsPlugin } from '../src/shared/blockIds.js'
import { indexDoc, keptText, baseText, pendingChanges, isBlockTarget, diffHunks, countChangeMarks } from '../src/shared/coach.js'
import { TEXT_BLOCK_TYPES } from '../src/shared/schema.js'

const here = dirname(fileURLToPath(import.meta.url))
const OUT = join(here, '..', 'out')
mkdirSync(OUT, { recursive: true })

const RUNS = Number(process.env.G1B_RUNS ?? 1000)
const SEED = 20261129

function mulberry32(a) {
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const VOCAB = [
  'Nguyễn', 'Thị', 'Thuỳ', 'Linh', 'đã', 'three', '3', 'quản', 'lý', 'dự', 'án', 'và', 'tăng', 'doanh', 'thu',
  '40%', 'Đại', 'học', 'Kinh', 'tế', 'thực', 'tập', 'sinh', 'team', 'of', 'led', 'Ran', '12', 'campaigns',
  'views.', '100k', 'Lumière,', 'bán', 'hàng', 'khách', 'Hà', 'Nội', 'a', 'the', 'x',
].map((w) => w.normalize('NFC'))

const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)]
const int = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1))
const words = (rng, lo, hi) => Array.from({ length: int(rng, lo, hi) }, () => pick(rng, VOCAB)).join(' ')

function randomDocJson(rng, genId) {
  const t = (text) => (text ? [{ type: 'text', text }] : [])
  const para = () => ({ type: 'paragraph', attrs: { id: genId() }, content: t(rng() < 0.05 ? '' : words(rng, 2, 12)) })
  const item = () => ({ type: 'listItem', attrs: { id: genId() }, content: [para()] })
  const list = () => ({ type: 'list', attrs: { id: genId(), style: pick(rng, ['bullet', 'numbered', 'check']) }, content: Array.from({ length: int(rng, 2, 4) }, item) })
  const block = () => (rng() < 0.5 ? para() : list())
  const entry = () => ({
    type: 'entry',
    attrs: { id: genId() },
    content: [
      { type: 'entryTitle', attrs: { id: genId() }, content: t(words(rng, 1, 4)) },
      { type: 'entryDate', attrs: { id: genId() }, content: t(words(rng, 1, 2)) },
      ...Array.from({ length: int(rng, 0, 3) }, block),
    ],
  })
  const section = () => ({
    type: 'section',
    attrs: { id: genId(), kind: 'custom' },
    content: [
      { type: 'sectionTitle', attrs: { id: genId() }, content: t(words(rng, 1, 2)) },
      ...Array.from({ length: int(rng, 1, 4) }, () => (rng() < 0.65 ? entry() : block())),
    ],
  })
  return {
    type: 'doc',
    content: [
      { type: 'header', content: [{ type: 'name', attrs: { id: genId() }, content: t(words(rng, 2, 3)) }, { type: 'contact', attrs: { id: genId() }, content: t(words(rng, 3, 6)) }] },
      ...Array.from({ length: int(rng, 2, 4) }, section),
    ],
  }
}

const TOKEN = /[\uE000-\uF8FF]/g
const stripTokens = (s) => s.replace(TOKEN, '')
const tokensIn = (doc) => [...doc.textContent.matchAll(TOKEN)].map((m) => m[0]).sort()

function logical(node) {
  const attrs = { ...node.attrs }
  delete attrs.suggest
  if (node.isTextblock) return { t: node.type.name, a: attrs, text: stripTokens(node.textContent) }
  const c = []
  node.forEach((child) => c.push(logical(child)))
  return { t: node.type.name, a: attrs, c }
}

function findLogical(tree, id, parent = null) {
  if (tree.a?.id === id) return { node: tree, parent }
  for (const child of tree.c ?? []) {
    const hit = findLogical(child, id, tree)
    if (hit) return hit
  }
  return null
}

function signatures(doc) {
  const out = new Map()
  doc.descendants((node) => {
    const id = node.attrs?.id
    if (!id) return true
    if (node.isTextblock) out.set(id, JSON.stringify(node.toJSON()))
    else {
      const kids = []
      node.forEach((c) => kids.push(c.attrs?.id ?? c.type.name))
      out.set(id, JSON.stringify({ a: node.attrs, kids }))
    }
    return true
  })
  return out
}

function subtreeIds(node) {
  const ids = new Set()
  if (node.attrs?.id) ids.add(node.attrs.id)
  node.descendants((n) => {
    if (n.attrs?.id) ids.add(n.attrs.id)
    return true
  })
  return ids
}

const stats = {
  runs: 0,
  ops: { replace_text: 0, insert_block: 0, delete_block: 0, move_block: 0 },
  opsSkippedByTool: 0,
  resolutions: { keep: 0, revert: 0 },
  runLevelResolutions: 0,
  secondRunRefusals: 0,
  typistTokens: 0,
  typistUndos: 0,
  undoAllChecks: 0,
  multiHunkReplaces: 0,
  moves: { keep: 0, revert: 0 },
}
const failures = []
const fail = (seed, clause, detail) => {
  failures.push({ seed, clause, detail })
}

function runOne(run) {
  const seed = SEED + run
  const rng = mulberry32(seed)
  let counter = 0
  const genId = () => `i${run}_${(counter++).toString(36)}`
  const baseDoc = schema.nodeFromJSON(randomDocJson(rng, genId))
  baseDoc.check()
  const auth = new Authority(schema, baseDoc, { genId })
  const holder = {
    state: EditorState.create({
      schema,
      doc: baseDoc,
      plugins: [collab({ version: 0, clientID: 1 }), history({ depth: 200 }), createBlockIdsPlugin({ genId })],
    }),
  }
  const client = new SyncClient({
    authority: auth,
    schema,
    getState: () => holder.state,
    dispatch: (tr) => {
      holder.state = holder.state.apply(tr)
    },
  })

  const textBlocks = [...indexDoc(baseDoc).values()].filter((e) => TEXT_BLOCK_TYPES.includes(e.node.type.name))
  const zone = new Set(textBlocks.filter(() => rng() < 0.5).map((e) => e.node.attrs.id))
  const baseLogical = logical(baseDoc)
  const model = structuredClone(baseLogical)

  const locked = new Set()
  const lockedSubtrees = new Set()
  const usedParents = new Set()
  const planned = []
  const live = []
  let tokenSeq = 0

  const doTypeToken = () => {
    const doc = holder.state.doc
    const candidates = []
    doc.descendants((node, pos) => {
      if (node.isTextblock && zone.has(node.attrs.id)) candidates.push({ node, pos })
      return true
    })
    if (!candidates.length) return
    const { node, pos } = pick(rng, candidates)
    const at = pos + 1 + int(rng, 0, node.content.size)
    const token = String.fromCharCode(0xe000 + tokenSeq++)
    const tr = closeHistory(holder.state.tr.insertText(token, at))
    holder.state = holder.state.apply(tr)
    live.push(token)
    stats.typistTokens++
  }

  const doUndo = () => {
    const before = tokensIn(holder.state.doc)
    let dispatched = null
    undo(holder.state, (tr) => {
      dispatched = tr
    })
    if (dispatched) holder.state = holder.state.apply(dispatched)
    const after = tokensIn(holder.state.doc)
    stats.typistUndos++
    const expectedGone = live.length ? live.pop() : null
    const gone = before.filter((tk) => !after.includes(tk))
    if (expectedGone === null) {
      if (gone.length) fail(seed, 'ctrl_z_never_undoes_coach', `undo removed ${gone} with no typist token live`)
    } else if (gone.length !== 1 || gone[0] !== expectedGone || before.length - after.length !== 1) {
      fail(seed, 'ctrl_z_never_undoes_coach', `undo removed ${JSON.stringify(gone)} expected ${expectedGone}`)
    }
  }

  const randomEdit = (current) => {
    const ws = current.length ? current.split(/(\s+)/).filter(Boolean) : []
    const mode = int(rng, 0, 4)
    if (mode === 0 && ws.length) {
      const i = int(rng, 0, ws.length - 1)
      if (ws[i].trim()) ws[i] = pick(rng, VOCAB)
      return ws.join('')
    }
    if (mode === 1) return `${current}${current ? ' ' : ''}${pick(rng, VOCAB)}`
    if (mode === 2 && ws.length > 2) {
      ws.splice(0, 2)
      return ws.join('').trim()
    }
    if (mode === 3) return words(rng, 1, 8)
    const out = ws.map((w) => (w.trim() && rng() < 0.3 ? pick(rng, VOCAB) : w)).join('')
    return out
  }

  const ancestorIds = (doc, pos) => {
    const $p = doc.resolve(pos)
    const ids = []
    for (let d = 1; d <= $p.depth; d++) if ($p.node(d).attrs?.id) ids.push($p.node(d).attrs.id)
    return ids
  }

  const planOp = (kind, runId) => {
    const doc = auth.doc
    const idx = indexDoc(doc)
    const entries = [...idx.values()]
    const suggestAbove = (e) => {
      const $p = doc.resolve(e.pos)
      for (let d = 0; d <= $p.depth; d++) if ($p.node(d).attrs?.suggest) return true
      return false
    }
    const free = (e) =>
      !locked.has(e.node.attrs.id) && !ancestorIds(doc, e.pos).some((a) => lockedSubtrees.has(a)) && !e.node.attrs.suggest && !suggestAbove(e)
    const noZone = (e) => ![...subtreeIds(e.node)].some((id) => zone.has(id))
    const subtreeFree = (e) => ![...subtreeIds(e.node)].some((id) => locked.has(id))
    const targets = entries.filter((e) => isBlockTarget(e) && free(e) && noZone(e) && subtreeFree(e) && !usedParents.has(e.parentId))
    const anchors = entries.filter((e) => isBlockTarget(e) && free(e) && !usedParents.has(e.parentId))
    if (kind === 'replace_text') {
      const c = entries.filter((e) => TEXT_BLOCK_TYPES.includes(e.node.type.name) && free(e) && !zone.has(e.node.attrs.id))
      if (!c.length) return null
      const e = pick(rng, c)
      const expect = keptText(e.node)
      let replace = randomEdit(expect)
      if (replace === expect) replace = `${expect} ${pick(rng, VOCAB)}`
      return { op: { op: 'replace_text', blockId: e.node.attrs.id, expect, replace }, runId, lock: [e.node.attrs.id], parents: [] }
    }
    if (kind === 'insert_block') {
      if (!anchors.length) return null
      const a = pick(rng, anchors)
      const isItem = a.node.type.name === 'listItem'
      const parentType = a.parent.type.name
      if (!isItem && parentType !== 'section' && parentType !== 'entry') return null
      const block = isItem ? { kind: 'listItem', text: words(rng, 1, 6) } : { kind: 'paragraph', style: 'normal', text: words(rng, 0, 6) }
      return { op: { op: 'insert_block', after: a.node.attrs.id, block }, runId, lock: [a.node.attrs.id], parents: [a.parentId] }
    }
    if (kind === 'delete_block') {
      if (!targets.length) return null
      const e = pick(rng, targets)
      return { op: { op: 'delete_block', target: e.node.attrs.id, expect: keptText(e.node) }, runId, lock: [...subtreeIds(e.node)], subtree: e.node.attrs.id, parents: [e.parentId] }
    }
    if (!targets.length || !anchors.length) return null
    const e = pick(rng, targets)
    const a = pick(rng, anchors.filter((x) => x !== e && !subtreeIds(e.node).has(x.node.attrs.id)))
    if (!a) return null
    return {
      op: { op: 'move_block', target: e.node.attrs.id, after: a.node.attrs.id },
      runId,
      lock: [...subtreeIds(e.node), a.node.attrs.id],
      subtree: e.node.attrs.id,
      parents: [e.parentId, a.parentId],
    }
  }

  const nOps = int(rng, 1, 5)
  const runIdA = `run_${run}_a`
  const kinds = ['replace_text', 'insert_block', 'delete_block', 'move_block']
  const weights = [0.4, 0.2, 0.2, 0.2]
  const kindOf = () => {
    const r = rng()
    let acc = 0
    for (let i = 0; i < kinds.length; i++) {
      acc += weights[i]
      if (r < acc) return kinds[i]
    }
    return kinds[0]
  }

  const applied = []
  const execOp = (spec) => {
    const before = auth.doc
    const res = auth.coach(spec.op, { runId: spec.runId })
    if (!res.ok) {
      if (['schema', 'noop'].includes(res.reason)) {
        stats.opsSkippedByTool++
        return
      }
      fail(seed, 'op_accepted', `${spec.op.op} refused ${res.reason}: ${JSON.stringify(spec.op).slice(0, 200)}`)
      return
    }
    stats.ops[spec.op.op]++
    for (const id of spec.lock) locked.add(id)
    if (spec.subtree) lockedSubtrees.add(spec.subtree)
    for (const p of spec.parents) usedParents.add(p)
    const beforeSig = signatures(before)
    const afterSig = signatures(auth.doc)
    const changed = new Set()
    for (const [id, sig] of afterSig) if (beforeSig.get(id) !== sig) changed.add(id)
    for (const id of beforeSig.keys()) if (!afterSig.has(id)) changed.add(id)
    const allowed = new Set([spec.op.blockId, spec.op.target].filter(Boolean))
    const idxAfter = indexDoc(auth.doc)
    const idxBefore = indexDoc(before)
    if (spec.op.op === 'insert_block') {
      for (const id of subtreeIds(idxAfter.get(res.newBlockId).node)) allowed.add(id)
      allowed.add(idxAfter.get(spec.op.after).parentId)
    }
    if (spec.op.op === 'move_block') {
      allowed.add(idxBefore.get(spec.op.target).parentId)
      allowed.add(idxAfter.get(spec.op.target).parentId)
    }
    const stray = [...changed].filter((id) => !allowed.has(id))
    if (stray.length) fail(seed, 'no_op_touches_unnamed_block', `${spec.op.op} changed ${stray.join(',')}`)
    const entry = { spec, res, kind: spec.op.op }
    if (spec.op.op === 'insert_block') entry.inserted = logical(idxAfter.get(res.newBlockId).node)
    if (spec.op.op === 'replace_text') {
      const node = idxAfter.get(spec.op.blockId).node
      const hunks = diffHunks(baseText(node), spec.op.replace)
      if (hunks.length > 1) stats.multiHunkReplaces++
      if (baseText(node) !== spec.op.expect) fail(seed, 'base_text', `base ${JSON.stringify(baseText(node))} op ${JSON.stringify(spec.op)} node ${JSON.stringify(node.toJSON().content)}`)
      if (keptText(node) !== spec.op.replace) fail(seed, 'kept_view_is_replace', `${keptText(node)} != ${spec.op.replace}`)
    }
    for (const mk of pendingChanges(auth.doc)) {
      if (mk.changeId === res.changeId && mk.runId !== spec.runId) fail(seed, 'library_accepts_ids', `runId lost: ${mk.runId}`)
    }
    applied.push(entry)
  }

  const attemptSecondRun = () => {
    const pend = pendingChanges(auth.doc)
    if (!pend.length) return
    const p = pick(rng, pend)
    const idx = indexDoc(auth.doc)
    const e = idx.get(p.blockId)
    if (!e) return
    const versionBefore = auth.version
    const docBefore = auth.doc
    const runId = `run_${run}_b`
    const attempts = []
    if (TEXT_BLOCK_TYPES.includes(e.node.type.name)) {
      attempts.push({ op: 'replace_text', blockId: p.blockId, expect: keptText(e.node), replace: `${keptText(e.node)} ${pick(rng, VOCAB)}` })
      if (e.parent && isBlockTarget({ node: e.parent, parent: null }) ) {
        const par = idx.get(e.parent.attrs.id)
        if (par) attempts.push({ op: 'delete_block', target: e.parent.attrs.id, expect: keptText(par.node) })
      }
    } else {
      attempts.push({ op: 'delete_block', target: p.blockId, expect: keptText(e.node) })
      attempts.push({ op: 'insert_block', after: p.blockId, block: { kind: e.node.type.name === 'listItem' ? 'listItem' : 'paragraph', text: 'zz' } })
      const inner = [...subtreeIds(e.node)].find((id) => idx.get(id) && TEXT_BLOCK_TYPES.includes(idx.get(id).node.type.name))
      if (inner) attempts.push({ op: 'replace_text', blockId: inner, expect: keptText(idx.get(inner).node), replace: 'zz zz' })
    }
    for (const op of attempts) {
      const res = auth.coach(op, { runId })
      if (res.ok || res.reason !== 'pending_change') {
        fail(seed, 'second_run_refuses', `${op.op} on pending ${p.kind} gave ${JSON.stringify(res).slice(0, 150)}`)
      } else {
        stats.secondRunRefusals++
      }
      if (auth.version !== versionBefore || !auth.doc.eq(docBefore)) fail(seed, 'second_run_refuses', 'refusal mutated the document')
    }
  }

  const coachQueue = []
  for (let i = 0; i < nOps; i++) coachQueue.push(kindOf())

  const chaos = (n) => {
    for (let i = 0; i < n; i++) {
      const r = rng()
      if (r < 0.4) doTypeToken()
      else if (r < 0.55) doUndo()
      else if (r < 0.8) client.send()
      else client.pull()
    }
  }

  chaos(int(rng, 2, 8))
  for (const kind of coachQueue) {
    let spec = null
    for (let tries = 0; tries < 6 && !spec; tries++) spec = planOp(kind, runIdA)
    if (spec) execOp(spec)
    chaos(int(rng, 0, 6))
  }
  if (rng() < 0.6) attemptSecondRun()
  if (!client.settle()) fail(seed, 'converges', 'client did not settle before resolution')
  if (!holder.state.doc.eq(auth.doc)) fail(seed, 'converges', 'client and authority differ after coach ops')

  const pendingBefore = pendingChanges(auth.doc)
  if (pendingBefore.length !== applied.length) fail(seed, 'pending_count', `${pendingBefore.length} pending vs ${applied.length} applied`)

  {
    let s = holder.state
    let guard = 0
    for (;;) {
      let t = null
      undo(s, (tr) => {
        t = tr
      })
      if (!t || guard++ > 500) break
      s = s.apply(t)
    }
    const stripped = stripTokensFromDoc(auth.doc)
    const afterUndo = stripTokensFromDoc(s.doc)
    stats.undoAllChecks++
    if (!stripped.eq(afterUndo)) fail(seed, 'ctrl_z_never_undoes_coach', 'undoing everything changed more than typist tokens')
    if (countChangeMarks(s.doc) !== countChangeMarks(auth.doc)) fail(seed, 'ctrl_z_never_undoes_coach', 'undo changed the count of coach marks')
  }

  const byRun = rng() < 0.2
  const decisions = new Map()
  const resolveActions = []
  if (byRun) {
    const mode = rng() < 0.5 ? 'keep' : 'revert'
    for (const a of applied) decisions.set(a.res.changeId, mode)
    resolveActions.push(() => {
      stats.runLevelResolutions++
      const out = auth.resolveRun(runIdA, mode)
      for (const o of out) if (!o.ok) fail(seed, 'resolve_run', `${o.reason}`)
    })
  } else {
    for (const a of applied) {
      const mode = rng() < 0.5 ? 'keep' : 'revert'
      decisions.set(a.res.changeId, mode)
    }
    const order = [...decisions.keys()].sort(() => rng() - 0.5)
    for (const id of order) {
      resolveActions.push(() => {
        const r = auth.resolve(id, decisions.get(id))
        if (!r.ok) fail(seed, 'resolve', `${id} ${decisions.get(id)} -> ${r.reason}`)
      })
    }
  }
  for (const act of resolveActions) {
    chaos(int(rng, 0, 4))
    act()
  }
  for (const m of decisions.values()) stats.resolutions[m]++

  if (!client.settle()) fail(seed, 'converges', 'client did not settle after resolution')
  if (!holder.state.doc.eq(auth.doc)) fail(seed, 'converges', 'client and authority differ after resolution')
  try {
    auth.doc.check()
    indexDoc(auth.doc)
  } catch (e) {
    fail(seed, 'schema_valid', String(e.message))
  }
  if (pendingChanges(auth.doc).length) fail(seed, 'resolved', 'pending changes remain')

  let nonNfc = false
  auth.doc.descendants((n) => {
    if (n.isText && n.text !== n.text.normalize('NFC')) nonNfc = true
    return true
  })
  if (nonNfc) fail(seed, 'nfc', 'non-NFC text in final doc')

  for (const a of applied) {
    const mode = decisions.get(a.res.changeId)
    const op = a.spec.op
    if (mode === 'keep') {
      if (op.op === 'replace_text') findLogical(model, op.blockId).node.text = op.replace
      else if (op.op === 'insert_block') {
        const { node: anchor, parent } = findLogical(model, op.after)
        parent.c.splice(parent.c.indexOf(anchor) + 1, 0, structuredClone(a.inserted))
      } else if (op.op === 'delete_block') {
        const { node, parent } = findLogical(model, op.target)
        parent.c.splice(parent.c.indexOf(node), 1)
      } else {
        const { node, parent } = findLogical(model, op.target)
        parent.c.splice(parent.c.indexOf(node), 1)
        const { node: anchor, parent: ap } = findLogical(model, op.after)
        ap.c.splice(ap.c.indexOf(anchor) + 1, 0, node)
        stats.moves.keep++
      }
    } else if (op.op === 'move_block') stats.moves.revert++
  }
  const actual = JSON.stringify(logical(auth.doc))
  const expected = JSON.stringify(model)
  if (actual !== expected) {
    fail(seed, 'revert_exact_keep_replaced', firstDiff(actual, expected))
  }
  const live2 = tokensIn(auth.doc)
  if (JSON.stringify(live2) !== JSON.stringify([...live].sort())) fail(seed, 'typist_text_preserved', `tokens ${live2} vs ${live}`)
}

function firstDiff(a, b) {
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  return `actual ...${a.slice(Math.max(0, i - 80), i + 80)} | expected ...${b.slice(Math.max(0, i - 80), i + 80)}`
}

function stripTokensFromDoc(doc) {
  const state = EditorState.create({ doc })
  const t = state.tr
  const ranges = []
  doc.descendants((node, pos) => {
    if (!node.isText) return true
    for (const m of node.text.matchAll(TOKEN)) ranges.push([pos + m.index, pos + m.index + m[0].length])
    return true
  })
  for (const [a, b] of ranges.reverse()) t.delete(a, b)
  return t.doc
}

function unitTests() {
  const results = []
  const check = (name, ok, detail = '') => {
    results.push({ name, ok: Boolean(ok), detail })
    if (!ok) failures.push({ seed: 'unit', clause: name, detail })
  }
  check('headless_no_dom', typeof document === 'undefined' && typeof window === 'undefined')
  let n = 0
  const genId = () => `u${n++}`
  const doc = schema.nodeFromJSON(randomDocJson(mulberry32(1), genId))
  const a = new Authority(schema, doc, { genId })
  const text = [...indexDoc(doc).values()].find((e) => e.node.type.name === 'paragraph' && e.node.textContent.length > 3)
  const id = text.node.attrs.id
  const orig = text.node.textContent
  const r1 = a.coach({ op: 'replace_text', blockId: id, expect: orig, replace: `${orig} one` }, { runId: 'R', changeId: 'chg-string-id' })
  check('library_accepts_string_changeId', r1.ok && pendingChanges(a.doc)[0].changeId === 'chg-string-id')
  check('runId_kept_on_marks', pendingChanges(a.doc)[0].runId === 'R')
  const r2 = a.coach({ op: 'replace_text', blockId: id, expect: `${orig} one`, replace: `${orig} two` }, { runId: 'R' })
  check('same_run_second_op_replaces_first', r2.ok && pendingChanges(a.doc).length === 1 && pendingChanges(a.doc)[0].changeId === r2.changeId, JSON.stringify(r2))
  check('same_run_kept_view', keptText(indexDoc(a.doc).get(id).node) === `${orig} two`)
  check('same_run_revert_restores', a.resolve(r2.changeId, 'revert').ok && indexDoc(a.doc).get(id).node.textContent === orig)
  const r3 = a.coach({ op: 'replace_text', blockId: id, expect: 'stale', replace: 'x' }, { runId: 'R' })
  check('out_of_date_refused_with_current', !r3.ok && r3.reason === 'out_of_date' && r3.current === orig)
  const r4 = a.coach({ op: 'replace_text', blockId: id, expect: orig, replace: 'Nguyễn'.normalize('NFD') }, { runId: 'R' })
  check('nfd_replace_refused', !r4.ok && r4.reason === 'not_nfc')
  const r5 = a.coach({ op: 'replace_text', blockId: 'nope', expect: '', replace: 'x' }, { runId: 'R' })
  check('unknown_block_refused', !r5.ok && r5.reason === 'no_such_block')
  const clientStep = (text) => {
    const st = EditorState.create({ doc: a.doc })
    const tr = st.tr.insertText(text, indexDoc(a.doc).get(id).pos + 1)
    return { version: a.version, steps: tr.steps.map((s) => s.toJSON()), clientID: 9 }
  }
  check('client_nfd_step_refused', a.receive(clientStep('Nguyễn'.normalize('NFD'))).reason === 'not_nfc')
  const nfdThenNfc = (() => {
    const st = EditorState.create({ doc: a.doc })
    const e = indexDoc(a.doc).get(id)
    const tr = st.tr.insertText('Nguyễn'.normalize('NFD'), e.pos + 1)
    const nfdText = 'Nguyễn'.normalize('NFD')
    tr.insertText('Nguyễn', e.pos + 1, e.pos + 1 + nfdText.length)
    return { version: a.version, steps: tr.steps.map((s) => s.toJSON()), clientID: 9 }
  })()
  check('client_nfd_then_normalized_batch_accepted', a.receive(nfdThenNfc).status === 'accepted')
  check('client_nfc_step_accepted', a.receive(clientStep('Nguyễn')).status === 'accepted')
  const stale = clientStep('x')
  stale.version = a.version - 1
  check('stale_client_step_behind', a.receive(stale).status === 'behind')
  const forged = (() => {
    const st = EditorState.create({ doc: a.doc })
    const e = indexDoc(a.doc).get(id)
    const tr = st.tr.addMark(e.pos + 1, e.pos + 2, schema.marks.insertion.create({ id: 'forged', runId: 'x' }))
    return { version: a.version, steps: tr.steps.map((s) => s.toJSON()), clientID: 9 }
  })()
  check('client_change_mark_refused', a.receive(forged).reason === 'client_change_mark')
  const plain = new Schema({
    nodes: { doc: { content: 'paragraph+' }, paragraph: { content: 'text*', toDOM: () => ['p', 0] }, text: {} },
    marks: addSuggestionMarks({}),
  })
  const mk = plain.mark('insertion', { id: 'chg-1', runId: 'R' })
  check('library_mark_has_no_runId_attr', !('runId' in mk.attrs) && mk.attrs.id === 'chg-1', JSON.stringify(mk.attrs))
  const plainDoc = plain.node('doc', null, [
    plain.node('paragraph', null, [plain.text('keep '), plain.text('old', [plain.mark('deletion', { id: 'chg-1' })]), plain.text('new', [plain.mark('insertion', { id: 'chg-1' })])]),
  ])
  let reverted = null
  revertSuggestion('chg-1')(EditorState.create({ doc: plainDoc }), (tr) => {
    reverted = tr.doc.textContent
  })
  check('library_headless_revert_with_string_id', reverted === 'keep old', String(reverted))
  const distDir = join(here, '..', 'node_modules', '@handlewithcare', 'prosemirror-suggest-changes', 'dist')
  const libSource = readdirSync(distDir).filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(distDir, f), 'utf8')).join('\n')
  check('library_0_1_8_has_no_preventJoin', !libSource.includes('preventJoin'))
  const A = [...indexDoc(doc).values()].filter((e) => e.node.type.name === 'paragraph' && e.node.textContent.length > 3)
  const adj = new Authority(schema, doc, { genId })
  const t1 = adj.coach({ op: 'replace_text', blockId: A[0].node.attrs.id, expect: A[0].node.textContent, replace: `${A[0].node.textContent} tail` }, { runId: 'X' })
  const t2 = adj.coach({ op: 'replace_text', blockId: A[1].node.attrs.id, expect: A[1].node.textContent, replace: `head ${A[1].node.textContent}` }, { runId: 'X' })
  adj.resolve(t1.changeId, 'revert')
  const left = pendingChanges(adj.doc)
  check('adjacent_changes_resolve_independently', t1.ok && t2.ok && left.length === 1 && left[0].changeId === t2.changeId)
  return results
}

function idPluginTests() {
  const out = []
  let n = 0
  const genId = () => `p${n++}`
  const doc = schema.nodeFromJSON(randomDocJson(mulberry32(7), genId))
  let state = EditorState.create({ schema, doc, plugins: [createBlockIdsPlugin({ genId })] })
  const para = [...indexDoc(doc).values()].find((e) => e.node.type.name === 'paragraph' && e.node.textContent.length > 4 && e.parent.type.name !== 'listItem')
  const mid = para.pos + 1 + 2
  state = state.apply(state.tr.split(mid))
  const ids = []
  state.doc.descendants((nd) => {
    if (nd.attrs?.id) ids.push(nd.attrs.id)
    return true
  })
  out.push({ name: 'ids_unique_after_split', ok: new Set(ids).size === ids.length })
  const copy = state.doc.nodeAt(para.pos)
  const paste = state.tr.insert(para.pos, copy)
  state = state.apply(paste)
  const ids2 = []
  state.doc.descendants((nd) => {
    if (nd.attrs?.id) ids2.push(nd.attrs.id)
    return true
  })
  out.push({ name: 'ids_unique_after_paste_duplicate', ok: new Set(ids2).size === ids2.length })
  const blank = schema.nodes.paragraph.create({}, schema.text('new'))
  state = state.apply(state.tr.insert(para.pos, blank))
  let missing = 0
  state.doc.descendants((nd) => {
    if (['paragraph', 'listItem', 'list', 'entry', 'section'].includes(nd.type.name) && !nd.attrs.id) missing++
    return true
  })
  out.push({ name: 'ids_assigned_on_create', ok: missing === 0 })
  for (const r of out) if (!r.ok) failures.push({ seed: 'idplugin', clause: r.name, detail: '' })
  return out
}

function probes() {
  const out = { typeInNamedBlock: { runs: 0, lost: 0, wrongText: 0 }, typeInMovedBlock: { runs: 0, tokenLost: 0 } }
  for (let i = 0; i < 200; i++) {
    const rng = mulberry32(SEED + 100000 + i)
    let n = 0
    const genId = () => `q${i}_${n++}`
    const doc = schema.nodeFromJSON(randomDocJson(rng, genId))
    const blocks = [...indexDoc(doc).values()]
    const makeClient = (auth) => {
      const holder = { state: EditorState.create({ schema, doc, plugins: [collab({ version: 0, clientID: 1 }), history()] }) }
      return { holder, client: new SyncClient({ authority: auth, schema, getState: () => holder.state, dispatch: (tr) => { holder.state = holder.state.apply(tr) } }) }
    }
    {
      const auth = new Authority(schema, doc, { genId })
      const { holder, client } = makeClient(auth)
      const e = pick(rng, blocks.filter((b) => b.node.type.name === 'paragraph' && b.node.textContent.length > 4))
      const at = e.pos + 1 + (rng() < 0.5 ? 0 : e.node.content.size)
      const token = String.fromCharCode(0xe000)
      holder.state = holder.state.apply(closeHistory(holder.state.tr.insertText(token, at)))
      const base = e.node.textContent
      const replace = `${base} ${pick(rng, VOCAB)}`
      const mode = rng() < 0.5 ? 'keep' : 'revert'
      const res = auth.coach({ op: 'replace_text', blockId: e.node.attrs.id, expect: base, replace }, { runId: 'P' })
      if (!res.ok) continue
      client.settle()
      auth.resolve(res.changeId, mode)
      client.settle()
      const text = indexDoc(auth.doc).get(e.node.attrs.id).node.textContent
      out.typeInNamedBlock.runs++
      if (!text.includes(token)) out.typeInNamedBlock.lost++
      else if (text.replace(token, '') !== (mode === 'keep' ? replace : base)) out.typeInNamedBlock.wrongText++
      if (!holder.state.doc.eq(auth.doc)) out.typeInNamedBlock.wrongText++
    }
    {
      const auth = new Authority(schema, doc, { genId })
      const { holder, client } = makeClient(auth)
      const movable = blocks.filter((b) => b.node.type.name === 'paragraph' && b.parent.type.name !== 'listItem' && b.node.textContent.length > 3)
      const anchors = blocks.filter((b) => isBlockTarget(b) && b.parent.type.name !== 'listItem')
      if (!movable.length) continue
      const e = pick(rng, movable)
      const a = pick(rng, anchors.filter((x) => x !== e))
      const token = String.fromCharCode(0xe001)
      holder.state = holder.state.apply(closeHistory(holder.state.tr.insertText(token, e.pos + 1)))
      const res = auth.coach({ op: 'move_block', target: e.node.attrs.id, after: a.node.attrs.id }, { runId: 'P' })
      if (!res.ok) continue
      client.settle()
      out.typeInMovedBlock.runs++
      if (!indexDoc(auth.doc).get(e.node.attrs.id).node.textContent.includes(token)) out.typeInMovedBlock.tokenLost++
    }
  }
  return out
}

const started = Date.now()
const unit = unitTests()
const idTests = idPluginTests()
const extraProbes = probes()
for (let run = 0; run < RUNS; run++) {
  stats.runs++
  try {
    runOne(run)
  } catch (e) {
    fail(SEED + run, 'exception', `${e.message}\n${e.stack?.split('\n').slice(1, 4).join('\n')}`)
  }
}
const byClause = {}
for (const f of failures) (byClause[f.clause] ??= []).push(f)
const summary = {
  gate: 'G1b',
  seed: SEED,
  runs: RUNS,
  node: process.version,
  durationMs: Date.now() - started,
  stats,
  unit,
  idTests,
  extraProbes,
  failedClauses: Object.fromEntries(Object.entries(byClause).map(([k, v]) => [k, { count: v.length, first: v.slice(0, 3) }])),
  passed: failures.length === 0,
}
writeFileSync(join(OUT, 'g1b-results.json'), JSON.stringify(summary, null, 2))
console.log(JSON.stringify({ passed: summary.passed, runs: RUNS, stats, failedClauses: summary.failedClauses }, null, 2))
process.exit(summary.passed ? 0 : 1)
