import { TextSelection } from '@tiptap/pm/state'

const NBSP = / /g

export const hasNbsp = (s) => s.includes(' ')

export function docNeedsFold(doc) {
  let hit = false
  doc.descendants((n) => {
    if (n.isText && (n.text !== n.text.normalize('NFC') || hasNbsp(n.text))) hit = true
    return !hit
  })
  return hit
}

export function foldTransaction(state) {
  const { doc, selection } = state
  const edits = []
  const seen = { nfc: 0, nbsp: 0 }
  doc.descendants((node, pos) => {
    if (!node.isText) return true
    const text = node.text
    if (text === text.normalize('NFC') && !hasNbsp(text)) return true
    for (const m of text.matchAll(/\S+| /g)) {
      const word = m[0]
      const fixed = word.replace(NBSP, ' ').normalize('NFC')
      if (fixed === word) continue
      if (word !== word.normalize('NFC')) seen.nfc++
      if (hasNbsp(word)) seen.nbsp++
      edits.push({ from: pos + m.index, to: pos + m.index + word.length, text: fixed, marks: node.marks, old: word })
    }
    return true
  })
  if (!edits.length) return null
  const tr = state.tr
  const caret = selection.empty && selection instanceof TextSelection ? selection.from : null
  let caretTarget = null
  for (const e of edits.reverse()) {
    if (caret !== null && caret >= e.from && caret <= e.to) {
      caretTarget = { from: e.from, inner: caret - e.from, old: e.old }
    }
    tr.replaceWith(e.from, e.to, state.schema.text(e.text, e.marks))
  }
  if (caretTarget) {
    const inner = caretTarget.old.slice(0, caretTarget.inner).replace(NBSP, ' ').normalize('NFC').length
    const mapped = tr.mapping.map(caretTarget.from, -1) + inner
    tr.setSelection(TextSelection.create(tr.doc, Math.min(mapped, tr.doc.content.size)))
  }
  tr.setMeta('addToHistory', false)
  return { tr, seen }
}

export function normalizeSlice(slice, schema) {
  const walk = (frag) => {
    const out = []
    frag.forEach((n) => {
      if (n.isText) out.push(schema.text(n.text.replace(NBSP, ' ').normalize('NFC'), n.marks))
      else out.push(n.copy(walk(n.content)))
    })
    return frag.constructor.fromArray(out)
  }
  return new slice.constructor(walk(slice.content), slice.openStart, slice.openEnd)
}
