import type { Node } from "@tiptap/pm/model"
import { Plugin, PluginKey } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"
import { type ListShape, listMarkers } from "../../../../domain/paper/lists.ts"
import { isTextOnlyChange } from "../../../../domain/paper/schema.ts"
import { toggleChecked } from "./commands.ts"

const key = new PluginKey<DecorationSet>("listMarkers")

/**
 * Only numbered lists need a decoration per item: their markers count. Bullet and check
 * markers follow each item's own indent or checked attribute, so editor.css draws them,
 * and typing in a long list keeps ProseMirror's view update free of decorations.
 */
function build(doc: Node): DecorationSet {
  const decorations: Decoration[] = []
  doc.descendants((node, pos) => {
    if (node.type.name !== "list") return true
    if (node.attrs.style !== "numbered") return false
    const items: ListShape["items"][number][] = []
    node.forEach((item) => items.push({ indent: item.attrs.indent, checked: item.attrs.checked }))
    const markers = listMarkers({
      style: node.attrs.style,
      numbering: node.attrs.numbering,
      items,
    })
    node.forEach((item, offset, i) => {
      const at = pos + 1 + offset
      decorations.push(Decoration.node(at, at + item.nodeSize, { "data-marker": markers[i]! }))
    })
    return false
  })
  return DecorationSet.create(doc, decorations)
}

/**
 * Each numbered item's marker, from the same `listMarkers` the page and PDF use, drawn by CSS
 * from `data-marker`. A marker changes only when the list's shape does, so typing inside an
 * item leaves the attribute as it is and the DOM untouched. Clicking a check list's box
 * checks the item.
 */
export function listMarkerPlugin(): Plugin {
  return new Plugin({
    key,
    state: {
      init: (_, state) => build(state.doc),
      apply: (tr, set, _old, state) => {
        if (!tr.docChanged) return set
        return isTextOnlyChange(tr) ? set.map(tr.mapping, tr.doc) : build(state.doc)
      },
    },
    props: {
      decorations: (state) => key.getState(state),
      handleDOMEvents: {
        mousedown(view, event) {
          const target = event.target as HTMLElement
          if (!target.classList?.contains("p-item") || !target.hasAttribute("data-checked")) {
            return false
          }
          const pos = view.posAtDOM(target, 0) - 1
          event.preventDefault()
          return toggleChecked(pos)(view.state, view.dispatch)
        },
      },
    },
  })
}
