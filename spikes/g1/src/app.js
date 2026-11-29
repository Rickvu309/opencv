import './styles.css'
import { Editor, Extension } from '@tiptap/core'
import { UndoRedo } from '@tiptap/extensions'
import { Plugin, TextSelection } from '@tiptap/pm/state'
import { closeHistory } from '@tiptap/pm/history'
import { collab, getVersion } from 'prosemirror-collab'
import { suggestChanges } from '@handlewithcare/prosemirror-suggest-changes'
import { schema, schemaExtensions, TEXT_BLOCK_TYPES } from './shared/schema.js'
import { Authority } from './shared/authority.js'
import { SyncClient } from './shared/client.js'
import { createBlockIdsPlugin } from './shared/blockIds.js'
import { DEMO_BLOCK, DEMO_RUN, DEMO_TEXT, SCRIPT_BASE, SCRIPT_IDS, sampleDocJson } from './shared/sample.js'
import { countChangeMarks, indexDoc, keptText, pendingChanges } from './shared/coach.js'
import { KeystrokeProbe } from './probe.js'
import { docNeedsFold, foldTransaction, normalizeSlice } from './nfc.js'
import { mountPanel } from './panel.js'

const params = new URLSearchParams(location.search)
export const config = {
  mode: params.get('mode') === 'bare' ? 'bare' : 'editor',
  tick: ['off', 'other', 'same'].includes(params.get('tick')) ? params.get('tick') : 'other',
  tickMs: Number(params.get('tickMs')) || 3000,
  fill: Number(params.get('fill')) || 1,
  lib: params.get('lib') === '1',
  fit: params.get('zoom') !== '100',
  burn: Number(params.get('burn')) || 0,
}

const genId = () => `b${Math.random().toString(36).slice(2, 10)}`
const stripTick = (s) => s.replace(/^·+|·+$/g, '')
const mount = document.querySelector('#sheet')

const hold = {
  view: null,
  backspace: false,
  get composing() {
    return Boolean(this.view?.composing)
  },
  get active() {
    return this.composing || this.backspace
  },
  onBackspace(onRelease) {
    this.backspace = true
    requestAnimationFrame(() => {
      this.backspace = false
      onRelease()
    })
  },
}

const state = {
  jumps: { count: 0, events: [] },
  remote: { landed: 0, maxHoldMs: 0, holds: [], byReason: { composition: 0, backspace: 0 } },
  undos: [],
  nfc: { fixes: 0, nbspFixes: 0 },
  lastInputAt: 0,
  tick: config.tick,
  records: [],
  jumpsSinceMark: 0,
}

function caretOf(view) {
  const sel = view.state.selection
  if (!(sel instanceof TextSelection)) return null
  const $h = sel.$head
  const pm = { blockId: $h.parent.attrs.id ?? null, offset: $h.parentOffset }
  let dom = null
  try {
    const r = view.domSelectionRange()
    if (r.focusNode && view.dom.contains(r.focusNode)) {
      const p = view.posAtDOM(r.focusNode, r.focusOffset)
      const $d = view.state.doc.resolve(p)
      dom = { blockId: $d.parent.attrs.id ?? null, offset: $d.parentOffset }
    }
  } catch {
    dom = null
  }
  return { pm, dom }
}

const sameCaret = (a, b) => a && b && a.blockId === b.blockId && a.offset === b.offset

function blocksOfDoc(doc) {
  const out = []
  doc.descendants((node) => {
    if (node.isTextblock) {
      out.push({
        id: node.attrs.id,
        type: node.type.name,
        text: stripTick(node.textContent),
        raw: node.textContent,
        kept: stripTick(keptText(node)),
      })
    }
    return true
  })
  return out
}

function diffRemoved(before, after) {
  let p = 0
  while (p < before.length && p < after.length && before[p] === after[p]) p++
  let s = 0
  while (s < before.length - p && s < after.length - p && before[before.length - 1 - s] === after[after.length - 1 - s]) s++
  return { removed: before.slice(p, before.length - s), added: after.slice(p, after.length - s) }
}

function describeUndo(beforeDoc, afterDoc) {
  const b = blocksOfDoc(beforeDoc)
  const a = new Map(blocksOfDoc(afterDoc).map((x) => [x.id, x]))
  const changes = []
  for (const blk of b) {
    const other = a.get(blk.id)
    if (!other) changes.push({ block: blk.id, removed: blk.raw, added: '', blockRemoved: true })
    else if (other.raw !== blk.raw) changes.push({ block: blk.id, ...diffRemoved(blk.raw, other.raw) })
  }
  const removedWords = changes.reduce((n, c) => n + (c.removed.trim() ? c.removed.trim().split(/\s+/).length : 0), 0)
  return {
    at: new Date().toISOString(),
    changes,
    removedWords,
    oneWord: changes.length === 1 && removedWords === 1 && !changes[0].blockRemoved,
    coachMarksBefore: countChangeMarks(beforeDoc),
    coachMarksAfter: countChangeMarks(afterDoc),
  }
}

function buildEditorAdapter() {
  const baseId = genId
  const authority = new Authority(schema, schema.nodeFromJSON(sampleDocJson(baseId, { fill: config.fill })), { genId: baseId })
  const demo = authority.coach(
    { op: 'replace_text', blockId: DEMO_BLOCK, expect: DEMO_TEXT, replace: DEMO_TEXT.replace('three', '3') },
    { runId: DEMO_RUN, changeId: 'chg_demo' },
  )
  if (!demo.ok) throw new Error(`demo change refused: ${demo.reason}`)
  const startVersion = authority.version
  let client = null
  let editor = null
  const afterRelease = () => client?.pull()

  const spikePlugins = () => [
    collab({ version: startVersion, clientID: 1 }),
    createBlockIdsPlugin({ genId }),
    new Plugin({
      view(view) {
        hold.view = view
        return {}
      },
      props: {
        handleDOMEvents: {
          keydown(_v, e) {
            state.lastInputAt = performance.now()
            if (config.burn) {
              const t0 = performance.now()
              while (performance.now() - t0 < config.burn);
            }
            if (e.key === 'Backspace') hold.onBackspace(afterRelease)
            if (e.key === 'Enter' && !_v.composing) _v.dispatch(closeHistory(_v.state.tr))
            return false
          },
          beforeinput(view, e) {
            state.lastInputAt = performance.now()
            if ((e.data === ' ' || e.inputType === 'insertParagraph') && !view.composing) {
              view.dispatch(closeHistory(view.state.tr))
            }
            return false
          },
          compositionstart() {
            state.lastInputAt = performance.now()
            return false
          },
          compositionend() {
            state.lastInputAt = performance.now()
            setTimeout(afterRelease, 0)
            return false
          },
        },
        transformPasted: (slice) => normalizeSlice(slice, editor.schema),
      },
    }),
    ...(config.lib ? [suggestChanges()] : []),
  ]

  const Spike = Extension.create({ name: 'spike', addProseMirrorPlugins: spikePlugins })
  editor = new Editor({
    element: mount,
    extensions: [...schemaExtensions, UndoRedo.configure({ depth: 200, newGroupDelay: 2000 }), Spike],
    content: authority.doc.toJSON(),
    editorProps: { attributes: { lang: 'vi', spellcheck: 'true', translate: 'no', id: 'editable' } },
  })
  const view = editor.view
  hold.view = view

  let before = null
  const tickLog = []
  client = new SyncClient({
    authority,
    schema: editor.schema,
    getState: () => view.state,
    dispatch: (tr) => view.dispatch(tr),
    hold: () => {
      if (!hold.active) return false
      state.remote.byReason[hold.composing ? 'composition' : 'backspace']++
      if (!state.pendingHoldStart) state.pendingHoldStart = performance.now()
      return true
    },
    canSend: () => !docNeedsFold(view.state.doc),
    onBeforeApply: () => {
      before = view.hasFocus() ? caretOf(view) : null
    },
    onApplied: (n, ids) => {
      const external = ids.some((c) => c !== 1)
      if (!external) return
      state.remote.landed++
      if (state.pendingHoldStart) {
        const ms = performance.now() - state.pendingHoldStart
        state.remote.holds.push(Math.round(ms))
        state.remote.maxHoldMs = Math.max(state.remote.maxHoldMs, Math.round(ms))
        state.pendingHoldStart = null
      }
      const snap = before
      const log = tickLog.splice(0)
      if (!snap) return
      const after = caretOf(view)
      if (!after) return
      const shift = log.filter((t) => t.blockId === snap.pm.blockId).reduce((x, t) => x + t.delta, 0)
      const want = { blockId: snap.pm.blockId, offset: Math.max(0, snap.pm.offset + (snap.pm.offset > 0 ? shift : 0)) }
      const pmMoved = !sameCaret(want, after.pm)
      const domMoved = Boolean(after.dom) && !sameCaret(after.pm, after.dom)
      if (pmMoved || domMoved) {
        state.jumps.count++
        state.jumpsSinceMark++
        state.jumps.events.push({ at: Math.round(performance.now()), before: snap.pm, want, afterPm: after.pm, afterDom: after.dom, pmMoved, domMoved })
      }
    },
  })

  editor.on('transaction', ({ transaction }) => {
    if (transaction.getMeta('history$')) {
      state.undos.push(describeUndo(transaction.before, transaction.doc))
      panelRefresh()
    }
  })

  setInterval(() => client.pull(), 40)
  setInterval(() => {
    if (!hold.active && performance.now() - state.lastInputAt > 250 && docNeedsFold(view.state.doc)) {
      const res = foldTransaction(view.state)
      if (res) {
        state.nfc.fixes += res.seen.nfc
        state.nfc.nbspFixes += res.seen.nbsp
        view.dispatch(res.tr)
      }
    }
    client.send()
  }, 400)

  const chooseTickBlock = () => {
    const doc = view.state.doc
    const focusId = caretOf(view)?.pm.blockId ?? SCRIPT_IDS.A
    const all = blocksOfDoc(doc).filter((b) => TEXT_BLOCK_TYPES.includes(b.type))
    if (state.tick === 'same') return focusId
    const scripts = new Set(Object.values(SCRIPT_IDS))
    const pool = all.filter((b) => b.id !== focusId && !scripts.has(b.id) && b.kept.length)
    return pool[Math.floor(Math.random() * pool.length)]?.id
  }
  let ticked = null
  setInterval(() => {
    if (ticked) {
      const r = authority.tick(ticked.id, ticked.where)
      if (r.ok) tickLog.push({ blockId: ticked.id, delta: r.delta })
      ticked = null
      return
    }
    if (state.tick === 'off') return
    const id = chooseTickBlock()
    const where = state.tick === 'same' ? 'start' : 'end'
    const r = id ? authority.tick(id, where) : null
    if (r?.ok) {
      ticked = { id, where }
      tickLog.push({ blockId: id, delta: r.delta })
    }
  }, config.tickMs)

  const focusBlock = (id, where = 'end') => {
    const e = indexDoc(view.state.doc).get(id)
    if (!e) return false
    const pos = where === 'start' ? e.pos + 1 : e.pos + e.node.nodeSize - 1 - (e.node.textContent.endsWith('·') ? 1 : 0)
    view.focus()
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)).scrollIntoView())
    return true
  }
  const selectText = (id, needle) => {
    const e = indexDoc(view.state.doc).get(id)
    if (!e) return false
    const at = e.node.textContent.indexOf(needle)
    if (at < 0) return false
    view.focus()
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, e.pos + 1 + at, e.pos + 1 + at + needle.length)))
    return true
  }
  const caretAfter = (id, needle) => {
    const e = indexDoc(view.state.doc).get(id)
    const at = e?.node.textContent.indexOf(needle) ?? -1
    if (at < 0) return false
    view.focus()
    const pos = e.pos + 1 + at + needle.length
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)))
    return true
  }

  const resetScripts = () => {
    const initial = { [SCRIPT_IDS.A]: '', [SCRIPT_IDS.B]: SCRIPT_BASE, [SCRIPT_IDS.C]: '', [SCRIPT_IDS.D]: SCRIPT_BASE }
    const tr = view.state.tr
    const idx = indexDoc(tr.doc)
    const c = idx.get(SCRIPT_IDS.C)
    const d = idx.get(SCRIPT_IDS.D)
    if (c && d && d.pos > c.pos + c.node.nodeSize) tr.delete(c.pos + c.node.nodeSize, d.pos)
    for (const id of [SCRIPT_IDS.D, SCRIPT_IDS.C, SCRIPT_IDS.B, SCRIPT_IDS.A]) {
      const e = indexDoc(tr.doc).get(id)
      const from = e.pos + 1
      const to = from + e.node.content.size
      if (initial[id]) tr.replaceWith(from, to, editor.schema.text(initial[id]))
      else if (to > from) tr.delete(from, to)
    }
    view.dispatch(tr.setMeta('addToHistory', false))
    focusBlock(SCRIPT_IDS.A)
  }

  const coach = {
    keep: () => authority.resolve('chg_demo', 'keep'),
    undo: () => authority.resolve('chg_demo', 'revert'),
    propose: () => {
      const e = indexDoc(authority.doc).get(DEMO_BLOCK)
      const cur = keptText(e.node)
      const next = cur.includes('three') ? cur.replace('three', '3') : cur.replace('3', 'three')
      return authority.coach({ op: 'replace_text', blockId: DEMO_BLOCK, expect: cur, replace: next }, { runId: DEMO_RUN })
    },
    pending: () => pendingChanges(authority.doc),
  }

  return {
    kind: 'editor',
    root: view.dom,
    editor,
    view,
    authority,
    client,
    blocks: () => blocksOfDoc(view.state.doc),
    serverBlocks: () => blocksOfDoc(authority.doc),
    blockAfter: (id) => {
      const b = blocksOfDoc(view.state.doc)
      const i = b.findIndex((x) => x.id === id)
      return i >= 0 ? b[i + 1] ?? null : null
    },
    focusBlock,
    selectText,
    caretAfter,
    coach,
    undoOnce: () => editor.commands.undo(),
    resetScripts,
    versions: () => ({ client: getVersion(view.state), server: authority.version }),
    caret: () => caretOf(view)?.pm ?? null,
  }
}

function buildBareAdapter() {
  const doc = sampleDocJson(genId, { fill: config.fill })
  const root = document.createElement('div')
  root.id = 'editable'
  root.className = 'bare'
  root.contentEditable = 'true'
  root.setAttribute('lang', 'vi')
  root.setAttribute('spellcheck', 'true')
  root.setAttribute('translate', 'no')
  const addP = (id, text, cls) => {
    const p = document.createElement('p')
    p.dataset.id = id
    p.className = cls
    p.textContent = text
    root.append(p)
  }
  const walk = (n) => {
    if (n.type === 'name') addP(n.attrs.id, n.content?.[0]?.text ?? '', 'b-name')
    else if (n.type === 'contact') addP(n.attrs.id, n.content?.[0]?.text ?? '', 'b-contact')
    else if (n.type === 'sectionTitle') addP(n.attrs.id, n.content?.[0]?.text ?? '', 'b-section')
    else if (n.type === 'entryTitle') addP(n.attrs.id, n.content?.[0]?.text ?? '', 'b-entry')
    else if (n.type === 'entryDate') addP(n.attrs.id, n.content?.[0]?.text ?? '', 'b-date')
    else if (n.type === 'paragraph') addP(n.attrs.id, n.content?.[0]?.text ?? '', 'b-para')
    else for (const c of n.content ?? []) walk(c)
  }
  walk(doc)
  mount.append(root)
  root.addEventListener('keydown', () => {
    state.lastInputAt = performance.now()
  })
  root.addEventListener('beforeinput', (e) => {
    if (e.inputType === 'historyUndo') {
      const before = new Map([...root.querySelectorAll('[data-id]')].map((p) => [p.dataset.id, lastBlocks.get(p.dataset.id) ?? p.textContent]))
      setTimeout(() => {
        const changes = []
        for (const p of root.querySelectorAll('[data-id]')) {
          const was = before.get(p.dataset.id)
          if (was !== p.textContent) changes.push({ block: p.dataset.id, ...diffRemoved(was, p.textContent) })
        }
        const removedWords = changes.reduce((n, c) => n + (c.removed.trim() ? c.removed.trim().split(/\s+/).length : 0), 0)
        state.undos.push({ at: new Date().toISOString(), changes, removedWords, oneWord: changes.length === 1 && removedWords === 1, coachMarksBefore: 0, coachMarksAfter: 0 })
        panelRefresh()
      }, 0)
    }
  })
  let lastBlocks = new Map()
  const snapshot = () => {
    lastBlocks = new Map([...root.querySelectorAll('[data-id]')].map((p) => [p.dataset.id, p.textContent]))
  }
  snapshot()
  root.addEventListener('input', snapshot)
  const els = () => [...root.querySelectorAll('p')]
  const toBlock = (p) => ({ id: p.dataset.id ?? null, type: 'paragraph', text: stripTick(p.textContent), raw: p.textContent, kept: stripTick(p.textContent) })
  const place = (id, fn) => {
    const p = root.querySelector(`[data-id="${id}"]`)
    if (!p) return false
    root.focus()
    const text = p.firstChild ?? p
    const r = document.createRange()
    fn(r, text, p)
    const s = getSelection()
    s.removeAllRanges()
    s.addRange(r)
    return true
  }
  return {
    kind: 'bare',
    root,
    blocks: () => els().map(toBlock),
    serverBlocks: () => [],
    blockAfter: (id) => {
      const p = root.querySelector(`[data-id="${id}"]`)
      const n = p?.nextElementSibling
      return n ? toBlock(n) : null
    },
    focusBlock: (id, where = 'end') =>
      place(id, (r, t, p) => {
        if (t.nodeType === 3) r.setStart(t, where === 'start' ? 0 : t.length)
        else r.setStart(p, 0)
        r.collapse(true)
      }),
    selectText: (id, needle) =>
      place(id, (r, t) => {
        const at = t.textContent.indexOf(needle)
        r.setStart(t, at)
        r.setEnd(t, at + needle.length)
      }),
    caretAfter: (id, needle) =>
      place(id, (r, t) => {
        const at = t.textContent.indexOf(needle) + needle.length
        r.setStart(t, at)
        r.collapse(true)
      }),
    coach: null,
    undoOnce: () => document.execCommand('undo'),
    resetScripts: () => {
      const text = { [SCRIPT_IDS.A]: '', [SCRIPT_IDS.B]: SCRIPT_BASE, [SCRIPT_IDS.C]: '', [SCRIPT_IDS.D]: SCRIPT_BASE }
      const c = root.querySelector(`[data-id="${SCRIPT_IDS.C}"]`)
      const d = root.querySelector(`[data-id="${SCRIPT_IDS.D}"]`)
      while (c.nextElementSibling && c.nextElementSibling !== d) c.nextElementSibling.remove()
      for (const [id, t] of Object.entries(text)) root.querySelector(`[data-id="${id}"]`).textContent = t
      snapshot()
    },
    versions: () => null,
    caret: () => null,
  }
}

let panelRefresh = () => {}
const adapter = config.mode === 'bare' ? buildBareAdapter() : buildEditorAdapter()
const probe = new KeystrokeProbe(adapter.root, { onSample: () => panelRefresh() })

const panel = mountPanel({
  adapter,
  probe,
  state,
  config,
  hold,
  setTick: (v) => {
    state.tick = v
  },
  versions: SPIKE_VERSIONS,
})
panelRefresh = panel.refresh

function fitZoom() {
  const wrap = document.querySelector('#sheetWrap')
  const z = config.fit ? Math.min(1, (document.documentElement.clientWidth - 24) / 794) : 1
  wrap.style.zoom = String(z)
  wrap.style.setProperty('--zoom', String(z))
}
fitZoom()
addEventListener('resize', fitZoom)

window.__spike = { adapter, probe, state, config, panel, hold, SCRIPT_BASE }
document.documentElement.dataset.ready = '1'
