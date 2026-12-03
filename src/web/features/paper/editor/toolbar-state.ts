import type { Editor } from "@tiptap/core"
import { redoDepth, undoDepth } from "@tiptap/pm/history"
import type { EditorState } from "@tiptap/pm/state"
import { useCallback, useSyncExternalStore } from "react"
import type { Numbering } from "../../../../domain/paper/lists.ts"
import type { Align, ParagraphStyle, Spacing } from "../../../../domain/paper/schema.ts"
import type { Design } from "../../../../domain/paper/templates.ts"
import { type Command, designOf } from "./commands.ts"
import { whenIdle } from "./idle.ts"

/** What the toolbar shows for the current selection. */
export type ToolbarState = {
  readonly marks: Readonly<Record<"bold" | "italic" | "underline" | "strike" | "link", boolean>>
  readonly color: string | null
  readonly highlight: string | null
  readonly style: ParagraphStyle | null
  readonly align: Align
  readonly spacing: Spacing
  readonly list: {
    readonly style: string
    readonly numbering: Numbering | null
    readonly strike: boolean
  } | null
  readonly design: Design
  readonly canUndo: boolean
  readonly canRedo: boolean
  readonly empty: boolean
}

export function toolbarState(state: EditorState): ToolbarState {
  const { $from, from, to, empty } = state.selection
  const marks = empty ? (state.storedMarks ?? $from.marks()) : []
  const has = (name: string) =>
    empty
      ? marks.some((m) => m.type.name === name)
      : state.doc.rangeHasMark(from, to, state.schema.marks[name]!)
  const tokenOf = (name: string) => {
    let token: string | null = null
    if (empty) token = (marks.find((m) => m.type.name === name)?.attrs.token as string) ?? null
    else {
      state.doc.nodesBetween(from, to, (node) => {
        const mark = node.marks.find((m) => m.type.name === name)
        if (mark && token === null) token = mark.attrs.token as string
      })
    }
    return token
  }
  const para = $from.parent.type.name === "paragraph" ? $from.parent : null
  let list: ToolbarState["list"] = null
  for (let d = $from.depth; d > 0; d--) {
    const node = $from.node(d)
    if (node.type.name === "list") {
      list = { style: node.attrs.style, numbering: node.attrs.numbering, strike: node.attrs.strike }
      break
    }
  }
  return {
    marks: {
      bold: has("bold"),
      italic: has("italic"),
      underline: has("underline"),
      strike: has("strike"),
      link: has("link"),
    },
    color: tokenOf("color"),
    highlight: tokenOf("highlight"),
    style: para ? para.attrs.style : null,
    align: para ? para.attrs.align : "left",
    spacing: para ? para.attrs.spacing : 1,
    list,
    design: designOf(state.doc),
    canUndo: undoDepth(state) > 0,
    canRedo: redoDepth(state) > 0,
    empty,
  }
}

type ToolbarStore = {
  value: ToolbarState
  key: string
  readonly listeners: Set<() => void>
}

const stores = new WeakMap<Editor, ToolbarStore>()

/** How long a typed letter may leave the toolbar unrefreshed while the thread is busy. */
const REFRESH_TIMEOUT_MS = 100

/**
 * One toolbar state per editor, shared by the header and the toolbar. A selection or mark
 * change refreshes it at once; a document change refreshes it when the thread is idle, so a
 * typed letter costs no toolbar work in its own frame.
 */
function storeFor(editor: Editor): ToolbarStore {
  const known = stores.get(editor)
  if (known) return known
  const value = toolbarState(editor.state)
  const store: ToolbarStore = { value, key: JSON.stringify(value), listeners: new Set() }
  let cancel: (() => void) | null = null
  const refresh = () => {
    cancel?.()
    cancel = null
    if (editor.isDestroyed) return
    const next = toolbarState(editor.state)
    const key = JSON.stringify(next)
    if (key === store.key) return
    store.value = next
    store.key = key
    for (const listener of store.listeners) listener()
  }
  editor.on("transaction", ({ transaction }) => {
    if (!transaction.docChanged) refresh()
    else cancel ??= whenIdle(refresh, REFRESH_TIMEOUT_MS)
  })
  editor.on("destroy", () => cancel?.())
  stores.set(editor, store)
  return store
}

/** The toolbar state, re-rendering only when what the toolbar shows changes. */
export function useToolbarState(editor: Editor): ToolbarState {
  const store = storeFor(editor)
  const subscribe = useCallback(
    (onChange: () => void) => {
      store.listeners.add(onChange)
      return () => {
        store.listeners.delete(onChange)
      }
    },
    [store],
  )
  return useSyncExternalStore(subscribe, () => store.value)
}

/** Runs a command on the editor and returns focus to the page. */
export function runCommand(editor: Editor, command: Command): boolean {
  const { view } = editor
  const ran = command(view.state, view.dispatch, view)
  view.focus()
  return ran
}
