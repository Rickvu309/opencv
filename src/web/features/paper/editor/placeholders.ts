import { t } from "@lingui/core/macro"
import type { Node } from "@tiptap/pm/model"
import { Plugin, PluginKey, type Transaction } from "@tiptap/pm/state"
import { isTextOnlyChange } from "../../../../domain/paper/schema.ts"
import { Decoration, DecorationSet } from "@tiptap/pm/view"
import type { IncomingGate } from "./incoming-gate.ts"

const key = new PluginKey<{ set: DecorationSet; stale: boolean }>("placeholders")

/** W4.1 and W4.2. Education entries ask for a school; every other entry for a role. */
export function placeholderFor(node: Node, ancestors: readonly Node[]): string | null {
  const section = ancestors.find((a) => a.type.name === "section")?.attrs.kind as string | undefined
  const inEntry = ancestors.some((a) => a.type.name === "entry")
  const inList = ancestors.some((a) => a.type.name === "listItem")
  switch (node.type.name) {
    case "name":
      return t`Your name`
    case "contact":
      return t`Email  |  Phone  |  City`
    case "sectionTitle":
      return t`Section title`
    case "entryTitle":
      return section === "education" ? t`School, degree` : t`Role, company`
    case "entryDate":
      return section === "education" ? t`Years` : t`Dates`
    case "paragraph":
      if (inEntry && inList) return t`What you did, and what changed because of it`
      if (section === "skills" && !inEntry) return t`Tools, software and languages`
      return null
    default:
      return null
  }
}

function build(doc: Node): DecorationSet {
  const decorations: Decoration[] = []
  const walk = (node: Node, pos: number, ancestors: Node[]) => {
    node.forEach((child, offset) => {
      const at = pos + offset
      if (child.isTextblock) {
        const text = child.content.size === 0 ? placeholderFor(child, ancestors) : null
        if (text) {
          decorations.push(Decoration.node(at, at + child.nodeSize, { "data-placeholder": text }))
        }
      } else if (!child.isLeaf) {
        walk(child, at + 1, [child, ...ancestors])
      }
    })
  }
  walk(doc, 0, [])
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
export function placeholderPlugin(gate: IncomingGate): Plugin {
  return new Plugin({
    key,
    state: {
      init: (_, state) => ({ set: build(state.doc), stale: false }),
      apply(tr, value, _old, state) {
        if (!tr.docChanged && !tr.getMeta(key)) return value
        if (gate.held) return { set: value.set.map(tr.mapping, tr.doc), stale: true }
        if (!value.stale && isTextOnlyChange(tr) && !emptinessChanged(tr)) {
          return { set: value.set.map(tr.mapping, tr.doc), stale: false }
        }
        return { set: build(state.doc), stale: false }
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
