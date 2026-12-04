import { t } from "@lingui/core/macro"
import { Editor, Extension } from "@tiptap/core"
import { baseKeymap, chainCommands } from "@tiptap/pm/commands"
import { closeHistory, history, redo, undo } from "@tiptap/pm/history"
import { keymap } from "@tiptap/pm/keymap"
import { Plugin } from "@tiptap/pm/state"
import { Step } from "@tiptap/pm/transform"
import type { EditorView } from "@tiptap/pm/view"
import { collab } from "prosemirror-collab"
import type { PaperDocJson } from "../../../../domain/paper/json.ts"
import { blockIdPlugin } from "../../../../domain/paper/schema.ts"
import type { PaperKind } from "../../../../domain/paper/templates.ts"
import {
  clearFormatting,
  enter,
  joinAfterList,
  indent,
  setAlign,
  setNumbering,
  setStyle,
  softEnter,
  toggleList,
  toggleMark,
} from "./commands.ts"
import type { IncomingGate } from "./incoming-gate.ts"
import { listInputRules } from "./input-rules.ts"
import { listMarkerPlugin } from "./markers.ts"
import { cleanPastedSlice } from "./nfc.ts"
import { paperExtensions } from "./nodes.ts"
import { placeholderPlugin } from "./placeholders.ts"

/** One word per Ctrl+Z: Space and Enter close the group, and a pause of 2 s does too. */
const NEW_GROUP_DELAY_MS = 2000

const newBlockId = () => crypto.randomUUID()

/**
 * The shortcuts the editor binds. Backspace keeps ProseMirror's own commands, plus a join onto
 * a list above; all of them act only at a block boundary, so a Backspace inside a word always reaches the browser untouched
 * (Vietnamese input rule 2). Undoing an input rule on Backspace is not bound for the same reason.
 */
export function paperKeymap() {
  return {
    ...baseKeymap,
    Enter: enter,
    "Shift-Enter": softEnter,
    Backspace: chainCommands(joinAfterList, baseKeymap.Backspace!),
    "Mod-z": undo,
    "Mod-y": redo,
    "Shift-Mod-z": redo,
    "Mod-b": toggleMark("bold"),
    "Mod-i": toggleMark("italic"),
    "Mod-u": toggleMark("underline"),
    "Shift-Mod-x": toggleMark("strike"),
    "Mod-Alt-0": setStyle("normal"),
    "Mod-Alt-1": setStyle("h1"),
    "Mod-Alt-2": setStyle("h2"),
    "Mod-Alt-3": setStyle("h3"),
    "Shift-Mod-7": setNumbering("1."),
    "Shift-Mod-8": toggleList("bullet"),
    "Shift-Mod-9": toggleList("check"),
    "Shift-Mod-l": setAlign("left"),
    "Shift-Mod-e": setAlign("center"),
    "Shift-Mod-r": setAlign("right"),
    "Shift-Mod-j": setAlign("justify"),
    "Mod-\\": clearFormatting,
    "Mod-]": indent(1),
    "Mod-[": indent(-1),
    Tab: indent(1),
    "Shift-Tab": indent(-1),
  }
}

/** Vietnamese input rule 4: `lang="vi"` and spellcheck, so the browser's vi-VN dictionary runs. */
export const EDITABLE_ATTRIBUTES = {
  lang: "vi",
  spellcheck: "true",
  translate: "no",
  class: "paper-editable",
  "aria-label": t`Paper`,
  "aria-multiline": "true",
  role: "textbox",
}

export type PaperEditorOptions = {
  readonly element: HTMLElement
  readonly kind: PaperKind
  readonly doc: PaperDocJson
  readonly version: number
  readonly clientId: string
  readonly gate: IncomingGate
  /** Called on every keydown, beforeinput and composition event, for the idle NFC fold. */
  readonly onInput: () => void
  readonly plugins?: readonly Plugin[]
}

/** ProseMirror's own default margin when it scrolls the caret into view. */
const SCROLL_MARGIN_PX = 5

/**
 * Scrolls only the sheet's scroller to the caret. ProseMirror's default measures every
 * ancestor up to the window on each keystroke, and nothing above the scroller scrolls.
 */
function scrollCaretIntoView(view: EditorView): boolean {
  const scroller = view.dom.closest<HTMLElement>("[data-paper-scroller]")
  if (!scroller) return false
  const caret = view.coordsAtPos(view.state.selection.head, 1)
  const box = scroller.getBoundingClientRect()
  const m = SCROLL_MARGIN_PX
  if (caret.top < box.top + m) scroller.scrollTop -= box.top + m - caret.top
  else if (caret.bottom > box.bottom - m) scroller.scrollTop += caret.bottom - box.bottom + m
  if (caret.left < box.left + m) scroller.scrollLeft -= box.left + m - caret.left
  else if (caret.right > box.right - m) scroller.scrollLeft += caret.right - box.right + m
  return true
}

export function createPaperEditor(o: PaperEditorOptions): Editor {
  const inputPlugin = new Plugin({
    props: {
      handleDOMEvents: {
        keydown(view, event) {
          o.onInput()
          if (event.key === "Backspace") o.gate.backspace()
          if (event.key === "Enter" && !view.composing) view.dispatch(closeHistory(view.state.tr))
          return false
        },
        beforeinput(view, event) {
          o.onInput()
          if (event.data === " " && !view.composing) view.dispatch(closeHistory(view.state.tr))
          return false
        },
        compositionstart() {
          o.onInput()
          return false
        },
        compositionend() {
          o.onInput()
          setTimeout(() => o.gate.compositionEnded(), 0)
          return false
        },
      },
      transformPasted: (slice, view) => cleanPastedSlice(slice, view.state.schema),
      handleScrollToSelection: scrollCaretIntoView,
    },
  })
  const plugins = Extension.create({
    name: "paper",
    addProseMirrorPlugins: () => [
      collab({ version: o.version, clientID: o.clientId }),
      history({ newGroupDelay: NEW_GROUP_DELAY_MS }),
      inputPlugin,
      listInputRules(),
      keymap(paperKeymap()),
      blockIdPlugin(newBlockId),
      placeholderPlugin(o.gate, o.kind),
      listMarkerPlugin(),
      ...(o.plugins ?? []),
    ],
  })
  return new Editor({
    element: o.element,
    extensions: [...paperExtensions(), plugins],
    content: o.doc as Record<string, unknown>,
    enableCoreExtensions: { keymap: false },
    injectCSS: false,
    enableInputRules: false,
    enablePasteRules: false,
    editorProps: { attributes: EDITABLE_ATTRIBUTES },
  })
}

/** Replays steps saved by an earlier tab on top of its confirmed document. */
export function replaySteps(view: EditorView, steps: readonly unknown[]): void {
  const tr = view.state.tr
  for (const json of steps) tr.step(Step.fromJSON(view.state.schema, json))
  if (tr.docChanged) view.dispatch(tr.setMeta("addToHistory", false))
}
