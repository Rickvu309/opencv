import type { Editor } from "@tiptap/core"
import { Plugin, PluginKey } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"
import { useEffect } from "react"

const key = new PluginKey<string | null>("coachWriting")

/**
 * W4.11: the block the Coach is writing right now gets a soft highlight, so the person sees
 * where the change will land while they keep typing elsewhere.
 */
export function writingPlugin(): Plugin<string | null> {
  return new Plugin<string | null>({
    key,
    state: {
      init: () => null,
      apply: (tr, value) => {
        const next = tr.getMeta(key) as string | null | undefined
        return next === undefined ? value : next
      },
    },
    props: {
      decorations(state) {
        const blockId = key.getState(state)
        if (!blockId) return null
        let found: Decoration | null = null
        state.doc.descendants((node, pos) => {
          if (found) return false
          if (node.attrs.id === blockId) {
            found = Decoration.node(pos, pos + node.nodeSize, { class: "is-coach-writing" })
            return false
          }
          return !node.isTextblock
        })
        return found ? DecorationSet.create(state.doc, [found]) : null
      },
    },
  })
}

/** Points the decoration at `blockId`, or clears it. */
export function useWritingDecoration(editor: Editor | null, blockId: string | null): void {
  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    if ((key.getState(editor.state) ?? null) === blockId) return
    editor.view.dispatch(editor.state.tr.setMeta(key, blockId).setMeta("addToHistory", false))
  }, [editor, blockId])
}
