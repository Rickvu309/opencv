import type { Node } from "@tiptap/pm/model"
import { EditorState, type Plugin, TextSelection } from "@tiptap/pm/state"
import type { EditorView } from "@tiptap/pm/view"
import { describe, expect, it } from "vitest"
import { listInputRules } from "./input-rules.ts"
import { paperSchema } from "./nodes.ts"

const schema = paperSchema("letter")
const rules: Plugin = listInputRules()

/** Types `text` one character at a time through the input rules, as the browser would. */
function type(
  text: string,
  start: Node = schema.nodeFromJSON({ type: "doc", content: [{ type: "paragraph" }] }),
) {
  let state = EditorState.create({ doc: start, plugins: [rules] })
  state = state.apply(state.tr.setSelection(TextSelection.atEnd(state.doc)))
  const view = {
    get state() {
      return state
    },
    composing: false,
    dispatch: (tr: import("@tiptap/pm/state").Transaction) => {
      state = state.apply(tr)
    },
  } as unknown as EditorView
  const fired: string[] = []
  for (const ch of text) {
    const { from, to } = state.selection
    const handled = rules.props.handleTextInput!.call(rules, view, from, to, ch, () => state.tr)
    if (handled) fired.push(ch)
    else view.dispatch(state.tr.insertText(ch, from, to))
  }
  return { state, fired }
}

const listStyle = (doc: Node) => {
  let style: string | null = null
  doc.descendants((n) => {
    if (n.type.name === "list") style = n.attrs.style
  })
  return style
}

describe("list input rules", () => {
  it("fire on the space after a marker at the start of a paragraph", () => {
    expect(listStyle(type("- ").state.doc)).toBe("bullet")
    expect(listStyle(type("1. ").state.doc)).toBe("numbered")
    expect(listStyle(type("[] ").state.doc)).toBe("check")
  })

  it("never fire inside a word", () => {
    for (const text of ["a- ", "x1. ", "đ- ", "Tuấn-1. ", "ab[] ", "-a ", "1.5 "]) {
      const { state, fired } = type(text)
      expect(fired, text).toEqual([])
      expect(listStyle(state.doc), text).toBeNull()
      expect(state.doc.textContent, text).toBe(text)
    }
  })

  it("leave every Vietnamese test script exactly as typed", () => {
    const scripts = [
      "Nguyễn Văn Tuấn, Đại học Bách khoa, thực tập sinh",
      "Nguyễn Văn Tuần - Đại học Kinh tế - 1. thực tập sinh",
      "dd\nd",
      "Quản lý dự án và tăng doanh thu 40% - 3 [x] tháng",
    ]
    for (const script of scripts) {
      for (const line of script.split("\n")) {
        const { state, fired } = type(line)
        expect(fired, line).toEqual([])
        expect(state.doc.textContent).toBe(line)
      }
    }
  })

  it("leave a paragraph inside a list alone", () => {
    const listed = schema.nodeFromJSON({
      type: "doc",
      content: [
        { type: "list", content: [{ type: "listItem", content: [{ type: "paragraph" }] }] },
      ],
    })
    const { fired } = type("- ", listed)
    expect(fired).toEqual([])
  })
})
