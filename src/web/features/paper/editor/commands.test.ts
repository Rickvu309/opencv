import type { Node, Schema } from "@tiptap/pm/model"
import { EditorState, TextSelection, type Transaction } from "@tiptap/pm/state"
import { history, undo } from "@tiptap/pm/history"
import { Step } from "@tiptap/pm/transform"
import { describe, expect, it } from "vitest"
import { listMarkers } from "../../../../domain/paper/lists.ts"
import { paperSchema } from "../../../../domain/paper/schema.ts"
import {
  type Command,
  clearFormatting,
  designOf,
  enter,
  joinAfterList,
  indent,
  setAlign,
  setCheckStrike,
  setDesign,
  setMark,
  setNumbering,
  setSpacing,
  setStyle,
  softEnter,
  stepSize,
  toggleChecked,
  toggleList,
  toggleMark,
} from "./commands.ts"
import { editorSchema } from "./nodes.ts"

const schema = editorSchema()
const t = (text: string, marks: object[] = []) => ({ type: "text", text, marks })
const p = (id: string, text = "", attrs: object = {}) => ({
  type: "paragraph",
  attrs: { id, ...attrs },
  content: text ? [t(text)] : [],
})
const item = (id: string, text: string, attrs: object = {}) => ({
  type: "listItem",
  attrs: { id, ...attrs },
  content: [p(`${id}p`, text)],
})

function cv(body: object[]): Node {
  return schema.nodeFromJSON({
    type: "doc",
    content: [
      p("n", "Linh Nguyen", { style: "title" }),
      p("c", "linh@example.test", { style: "subtitle" }),
      p("st", "Experience", { style: "h1" }),
      ...body,
    ],
  })
}

/** Selects from the start of `fromText` to the end of `toText` (or the caret at `fromText`'s end). */
function select(doc: Node, fromText: string, toText?: string, offset?: number): EditorState {
  const find = (text: string) => {
    let at = -1
    doc.descendants((node, pos) => {
      if (at < 0 && node.isText && node.text!.includes(text)) at = pos + node.text!.indexOf(text)
      return at < 0
    })
    if (at < 0) throw new Error(`no ${text}`)
    return at
  }
  const from = find(fromText)
  const to =
    toText === undefined ? from + (offset ?? fromText.length) : find(toText) + toText.length
  const state = EditorState.create({ doc, plugins: [history()] })
  return state.apply(state.tr.setSelection(TextSelection.create(doc, from, to)))
}

/** Runs the command and checks the server's schema takes every step it made. */
function run(state: EditorState, command: Command): EditorState {
  let tr: Transaction | null = null
  expect(command(state, (t) => (tr = t))).toBe(true)
  const sent = tr! as Transaction
  let serverDoc = paperSchema.nodeFromJSON(state.doc.toJSON())
  for (const step of sent.steps) {
    serverDoc = Step.fromJSON(paperSchema, step.toJSON()).apply(serverDoc).doc!
    serverDoc.check()
  }
  expect(serverDoc.toJSON()).toEqual(sent.doc.toJSON())
  return state.apply(sent)
}

/** The text after the name and contact lines, one block per "|". */
const textOf = (state: EditorState) =>
  state.doc.textBetween(
    state.doc.child(0).nodeSize + state.doc.child(1).nodeSize,
    state.doc.content.size,
    "|",
  )
const findNode = (doc: Node, type: string, nth = 0) => {
  const out: Node[] = []
  doc.descendants((n) => {
    if (n.type.name === type) out.push(n)
  })
  return out[nth]!
}
const marksAt = (state: EditorState, text: string) => {
  let names: string[] = []
  state.doc.descendants((n) => {
    if (n.isText && n.text === text) names = n.marks.map((m) => m.type.name)
  })
  return names
}

describe("the editor's schema", () => {
  it("matches the server's schema node for node", () => {
    const ours: Schema = editorSchema()
    const theirs = paperSchema
    expect(Object.keys(ours.nodes).sort()).toEqual(Object.keys(theirs.nodes).sort())
    expect(Object.keys(ours.marks).sort()).toEqual(Object.keys(theirs.marks).sort())
    for (const [name, type] of Object.entries(theirs.nodes)) {
      const mine = ours.nodes[name]!
      expect(mine.spec.content ?? "", name).toBe(type.spec.content ?? "")
      expect(mine.spec.marks, name).toBe(type.spec.marks)
      expect(mine.spec.group, name).toBe(type.spec.group)
      const defaults = (t: typeof type) =>
        Object.fromEntries(Object.entries(t.spec.attrs ?? {}).map(([k, a]) => [k, a.default]))
      expect(defaults(mine), name).toEqual(defaults(type))
    }
    for (const [name, type] of Object.entries(theirs.marks)) {
      expect(Object.keys(ours.marks[name]!.spec.attrs ?? {}).sort(), name).toEqual(
        Object.keys(type.spec.attrs ?? {}).sort(),
      )
    }
  })

  it("parses a Letter from the server unchanged", () => {
    const json = { type: "doc", content: [p("a", "Kính gửi")] }
    const doc = editorSchema().nodeFromJSON(json)
    expect(paperSchema.nodeFromJSON(doc.toJSON()).toJSON()).toEqual(doc.toJSON())
  })
})

describe("toolbar commands", () => {
  const doc = cv([p("a", "Ran 12 campaigns"), p("b", "Wrote weekly scripts")])

  it("bold, italic, underline and strike toggle on the selection", () => {
    for (const mark of ["bold", "italic", "underline", "strike"] as const) {
      const on = run(select(doc, "campaigns"), toggleMark(mark))
      expect(marksAt(on, "campaigns")).toEqual([mark])
      const off = run(on.apply(on.tr.setSelection(on.selection)), toggleMark(mark))
      expect(marksAt(off, "campaigns")).toEqual([])
    }
  })

  it("text color, highlight and link set and clear", () => {
    let state = run(select(doc, "campaigns"), setMark("color", { token: "red" }))
    expect(marksAt(state, "campaigns")).toEqual(["color"])
    state = run(state, setMark("highlight", { token: "yellow" }))
    state = run(state, setMark("link", { href: "https://example.test" }))
    expect(marksAt(state, "campaigns").sort()).toEqual(["color", "highlight", "link"])
    state = run(state, setMark("color", null))
    expect(marksAt(state, "campaigns").sort()).toEqual(["highlight", "link"])
  })

  it("clear formatting removes formatting and keeps Coach change marks", () => {
    const marked = cv([
      {
        type: "paragraph",
        attrs: { id: "a" },
        content: [
          t("Ran ", [{ type: "bold" }]),
          t("three", [{ type: "deletion", attrs: { changeId: "c1", runId: "r1" } }]),
        ],
      },
    ])
    const state = run(select(marked, "Ran", "three"), clearFormatting)
    expect(marksAt(state, "Ran ")).toEqual([])
    expect(marksAt(state, "three")).toEqual(["deletion"])
  })

  it("text styles, alignment and line spacing set paragraph attributes", () => {
    let state = run(select(doc, "Ran", "Wrote"), setStyle("h2"))
    state = run(state, setAlign("center"))
    state = run(state, setSpacing(1.5))
    for (const n of [3, 4]) {
      const para = findNode(state.doc, "paragraph", n)
      expect(para.textContent).toMatch(/^(Ran|Wrote)/)
      expect(para.attrs).toMatchObject({ style: "h2", align: "center", spacing: 1.5 })
    }
  })

  it("indent and outdent move list items one level, within bounds", () => {
    const listed = cv([
      { type: "list", attrs: { id: "l" }, content: [item("i1", "One"), item("i2", "Two")] },
    ])
    let state = run(select(listed, "Two"), indent(1))
    expect(findNode(state.doc, "listItem", 1).attrs.indent).toBe(1)
    state = run(state, indent(-1))
    expect(findNode(state.doc, "listItem", 1).attrs.indent).toBe(0)
    expect(indent(-1)(state)).toBe(false)
  })

  it("bulleted, numbered and check lists wrap, switch and lift", () => {
    let state = run(select(doc, "Ran", "Wrote"), toggleList("bullet"))
    expect(findNode(state.doc, "list").attrs.style).toBe("bullet")
    expect(findNode(state.doc, "list").childCount).toBe(2)
    expect(textOf(state)).toBe("Experience|Ran 12 campaigns|Wrote weekly scripts")
    state = run(state, toggleList("numbered"))
    expect(findNode(state.doc, "list").attrs.style).toBe("numbered")
    state = run(state, toggleList("check"))
    expect(findNode(state.doc, "listItem").attrs.checked).toBe(false)
    state = run(state, toggleList("check"))
    expect(findNode(state.doc, "list")).toBeUndefined()
    expect(textOf(state)).toBe("Experience|Ran 12 campaigns|Wrote weekly scripts")
  })

  it("numbered presets and check styles land on the chosen one", () => {
    const listed = cv([
      {
        type: "list",
        attrs: { id: "l" },
        content: [
          item("i1", "One"),
          item("i2", "Two", { indent: 1 }),
          item("i3", "Three", { indent: 2 }),
        ],
      },
    ])
    let state = run(select(listed, "One"), setNumbering("1.1."))
    const list = findNode(state.doc, "list")
    expect(list.attrs).toMatchObject({ style: "numbered", numbering: "1.1." })
    const items = [0, 1, 2].map((i) => ({ indent: list.child(i).attrs.indent, checked: null }))
    expect(listMarkers({ style: "numbered", numbering: "1.1.", items })).toEqual([
      "1.",
      "1.1.",
      "1.1.1.",
    ])
    state = run(state, setCheckStrike(false))
    expect(findNode(state.doc, "list").attrs).toMatchObject({ style: "check", strike: false })
  })

  it("a check list item checks and unchecks", () => {
    const listed = cv([
      {
        type: "list",
        attrs: { id: "l", style: "check" },
        content: [item("i1", "One", { checked: false })],
      },
    ])
    let pos = -1
    listed.descendants((n, at) => {
      if (n.type.name === "listItem") pos = at
    })
    let state = run(select(listed, "One"), toggleChecked(pos))
    expect(findNode(state.doc, "listItem").attrs.checked).toBe(true)
    state = run(state, toggleChecked(pos))
    expect(findNode(state.doc, "listItem").attrs.checked).toBe(false)
  })

  it("Template, font and size change in one step that one undo reverts", () => {
    let state = select(doc, "Ran")
    state = run(state, setDesign({ template: "modern" }))
    expect(designOf(state.doc).template).toBe("modern")
    state = run(state, setDesign({ font: "tinos" }))
    state = run(state, stepSize(1))
    expect(designOf(state.doc)).toMatchObject({ template: "modern", font: "tinos", size: 12 })
    expect(stepSize(1)(state)).toBe(false)
    undo(state, (tr) => {
      state = state.apply(tr)
    })
    expect(designOf(state.doc).size).toBe(11)
  })
})

describe("Enter", () => {
  it("starts a new item, and leaves the list from an empty one", () => {
    const listed = cv([{ type: "list", attrs: { id: "l" }, content: [item("i1", "One")] }])
    let state = run(select(listed, "One"), enter)
    expect(findNode(state.doc, "list").childCount).toBe(2)
    state = run(state, enter)
    expect(findNode(state.doc, "list").childCount).toBe(1)
    expect(state.selection.$from.parent.type.name).toBe("paragraph")
    expect(state.selection.$from.node(-1).type.name).toBe("doc")
  })
})

/** Each top-level line as `style:text`, list items as `li:text`. */
const linesOf = (doc: Node) => {
  const out: string[] = []
  doc.forEach((block) => {
    if (block.type.name === "list") block.forEach((i) => out.push(`li:${i.textContent}`))
    else out.push(`${block.attrs.style as string}:${block.textContent}`)
  })
  return out
}

describe("Shift+Enter", () => {
  it("starts a second line in the same style outside a list", () => {
    const start = select(cv([]), "linh@example.test", undefined, 0)
    const end = start.selection.from + "linh@example.test".length
    const atEnd = start.apply(start.tr.setSelection(TextSelection.create(start.doc, end)))
    const state = run(atEnd, softEnter)
    expect(linesOf(state.doc)).toEqual([
      "title:Linh Nguyen",
      "subtitle:linh@example.test",
      "subtitle:",
      "h1:Experience",
    ])
    expect(state.selection.$from.parent.attrs.style).toBe("subtitle")
  })

  it("starts the next item in a list", () => {
    const listed = cv([{ type: "list", attrs: { id: "l" }, content: [item("i1", "One")] }])
    expect(findNode(run(select(listed, "One"), softEnter).doc, "list").childCount).toBe(2)
  })
})

describe("Backspace after a list", () => {
  it("joins the line onto the list's last item", () => {
    const doc = cv([
      { type: "list", attrs: { id: "l" }, content: [item("i1", "Ran 12 campaigns. ")] },
      p("ed", "Education", { style: "h1" }),
    ])
    const state = run(select(doc, "Education", undefined, 0), joinAfterList)
    expect(linesOf(state.doc).slice(3)).toEqual(["li:Ran 12 campaigns. Education"])
  })

  it("leaves every other line to ProseMirror's own Backspace", () => {
    expect(joinAfterList(select(cv([]), "Experience", undefined, 0))).toBe(false)
    expect(joinAfterList(select(cv([]), "Experience", undefined, 2))).toBe(false)
  })
})
