import { t } from "@lingui/core/macro"
import type { Node } from "@tiptap/pm/model"
import { Plugin, PluginKey, type Transaction } from "@tiptap/pm/state"
import { isTextOnlyChange } from "../../../../domain/paper/schema.ts"
import { Decoration, DecorationSet } from "@tiptap/pm/view"
import type { PaperKind } from "../../../../domain/paper/templates.ts"
import type { IncomingGate } from "./incoming-gate.ts"

const key = new PluginKey<{ set: DecorationSet; stale: boolean }>("placeholders")

/**
 * W4.1 and W4.2, for a CV. The hint follows the paragraph's style, and under an Education or
 * Skills heading it asks for that section's kind of line. A Letter has no hints.
 */
export function placeholderFor(node: Node, section: string, inList: boolean): string | null {
  switch (node.attrs.style) {
    case "title":
      return t`Your name`
    case "subtitle":
      return t`Email  |  Phone  |  City`
    case "h1":
      return t`Section title`
    case "h3":
      return section === "education" ? t`School, degree  ·  Years` : t`Role, company  ·  Dates`
    default:
      if (inList) return t`What you did, and what changed because of it`
      if (section === "skills") return t`Tools, software and languages`
      return null
  }
}

function build(doc: Node, kind: PaperKind): DecorationSet {
  if (kind !== "cv") return DecorationSet.empty
  const decorations: Decoration[] = []
  let section = ""
  const mark = (node: Node, at: number, inList: boolean) => {
    const text = node.content.size === 0 ? placeholderFor(node, section, inList) : null
    if (text)
      decorations.push(Decoration.node(at, at + node.nodeSize, { "data-placeholder": text }))
  }
  doc.forEach((block, pos) => {
    if (block.attrs.style === "h1") section = block.textContent.trim().toLowerCase()
    if (block.isTextblock) mark(block, pos, false)
    else
      block.descendants((child, at) => (child.isTextblock ? mark(child, pos + 1 + at, true) : true))
  })
  return DecorationSet.create(doc, decorations)
}

/** Whether a text change emptied a block or typed into an empty one. */
function emptinessChanged(tr: Transaction): boolean {
  return tr.steps.some((step, i) => {
    const { from } = step as unknown as { from: number }
    const was = tr.docs[i]!.resolve(from).parent.content.size === 0
    const after = tr.mapping.slice(i).map(from)
    return was !== (tr.doc.resolve(after).parent.content.size === 0)
  })
}

/**
 * Placeholders are decorations, never text. While the gate holds, the old set only maps
 * forward, so the block being composed in is never rewritten; the gate's release refreshes it.
 */
export function placeholderPlugin(gate: IncomingGate, kind: PaperKind): Plugin {
  return new Plugin({
    key,
    state: {
      init: (_, state) => ({ set: build(state.doc, kind), stale: false }),
      apply(tr, value, _old, state) {
        if (!tr.docChanged && !tr.getMeta(key)) return value
        if (gate.held) return { set: value.set.map(tr.mapping, tr.doc), stale: true }
        if (!value.stale && isTextOnlyChange(tr) && !emptinessChanged(tr)) {
          return { set: value.set.map(tr.mapping, tr.doc), stale: false }
        }
        return { set: build(state.doc, kind), stale: false }
      },
    },
    props: {
      decorations: (state) => key.getState(state)?.set,
    },
    view(view) {
      const off = gate.onRelease(() => {
        if (key.getState(view.state)?.stale) view.dispatch(view.state.tr.setMeta(key, true))
      })
      return { destroy: off }
    },
  })
}
