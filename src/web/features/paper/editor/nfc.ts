import { Fragment, type Node, type Schema, Slice } from "@tiptap/pm/model"
import { type EditorState, TextSelection, type Transaction } from "@tiptap/pm/state"
import { isNfc } from "../../../../domain/text.ts"

const CHANGE_MARKS = new Set(["insertion", "deletion"])

/**
 * Vietnamese input rule 3: text becomes NFC at the boundaries. A paste is one, and it also
 * drops Coach change marks, which only the server writes.
 */
export function cleanPastedSlice(slice: Slice, schema: Schema): Slice {
  const walk = (fragment: Fragment): Fragment => {
    const out: Node[] = []
    fragment.forEach((node) => {
      if (node.isText) {
        const marks = node.marks.filter((m) => !CHANGE_MARKS.has(m.type.name))
        out.push(schema.text(node.text!.normalize("NFC"), marks))
      } else {
        out.push(node.copy(walk(node.content)))
      }
    })
    return Fragment.fromArray(out)
  }
  return new Slice(walk(slice.content), slice.openStart, slice.openEnd)
}

/** Nodes already known to be NFC. Nodes are immutable, so a typed letter checks one path. */
const nfcNodes = new WeakSet<Node>()

export function docIsNfc(doc: Node): boolean {
  if (nfcNodes.has(doc)) return true
  let nfc = doc.isText ? isNfc(doc.text!) : true
  doc.forEach((child) => {
    if (nfc && !docIsNfc(child)) nfc = false
  })
  if (nfc) nfcNodes.add(doc)
  return nfc
}

/**
 * Rewrites words that are not NFC, such as the output of Unikey's "tổ hợp" mode. The word
 * around the caret stays as typed unless `caretWordToo`, because a backspace-replace input
 * method counts the code points it wrote and would delete the wrong ones after a fold.
 */
export function foldToNfc(state: EditorState, caretWordToo: boolean): Transaction | null {
  const caret = state.selection.empty ? state.selection.from : null
  const edits: { from: number; to: number; text: string; node: Node }[] = []
  state.doc.descendants((node, pos) => {
    if (!node.isText || isNfc(node.text!)) return true
    for (const match of node.text!.matchAll(/\S+/g)) {
      const word = match[0]
      if (isNfc(word)) continue
      const from = pos + match.index
      const to = from + word.length
      if (!caretWordToo && caret !== null && caret >= from && caret <= to) continue
      edits.push({ from, to, text: word.normalize("NFC"), node })
    }
    return true
  })
  if (edits.length === 0) return null
  const tr = state.tr
  let caretMove: { from: number; offset: number } | null = null
  for (const edit of edits.reverse()) {
    if (caret !== null && caret >= edit.from && caret <= edit.to) {
      const typed = state.doc.textBetween(edit.from, caret)
      caretMove = { from: edit.from, offset: typed.normalize("NFC").length }
    }
    tr.replaceWith(edit.from, edit.to, state.schema.text(edit.text, edit.node.marks))
  }
  if (caretMove) {
    tr.setSelection(
      TextSelection.create(tr.doc, tr.mapping.map(caretMove.from, -1) + caretMove.offset),
    )
  }
  return tr.setMeta("addToHistory", false)
}
