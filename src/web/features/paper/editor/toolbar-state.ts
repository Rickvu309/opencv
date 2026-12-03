import type { Editor } from "@tiptap/core"
import { redoDepth, undoDepth } from "@tiptap/pm/history"
import type { EditorState } from "@tiptap/pm/state"
import { useCallback, useRef, useSyncExternalStore } from "react"
import type { Numbering } from "../../../../domain/paper/lists.ts"
import type { Align, ParagraphStyle, Spacing } from "../../../../domain/paper/schema.ts"
import type { Design } from "../../../../domain/paper/templates.ts"
import { type Command, designOf } from "./commands.ts"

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

/**
 * The toolbar state, re-rendering only when what the toolbar shows changes, so typing a
 * letter costs a comparison and no React render.
 */
export function useToolbarState(editor: Editor): ToolbarState {
  const last = useRef<{ state: EditorState; key: string; value: ToolbarState } | null>(null)
  const subscribe = useCallback(
    (onChange: () => void) => {
      editor.on("transaction", onChange)
      return () => {
        editor.off("transaction", onChange)
      }
    },
    [editor],
  )
  const read = useCallback(() => {
    const state = editor.state
    if (last.current?.state === state) return last.current.value
    const value = toolbarState(state)
    const key = JSON.stringify(value)
    if (last.current?.key !== key) last.current = { state, key, value }
    else last.current = { ...last.current, state }
    return last.current.value
  }, [editor])
  return useSyncExternalStore(subscribe, read)
}

/** Runs a command on the editor and returns focus to the page. */
export function runCommand(editor: Editor, command: Command): boolean {
  const { view } = editor
  const ran = command(view.state, view.dispatch, view)
  view.focus()
  return ran
}
