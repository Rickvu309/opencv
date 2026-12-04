import type { Node } from "prosemirror-model"
import { EditorState, TextSelection } from "prosemirror-state"
import { describe, expect, it } from "vitest"
import { remapBlockIds } from "./json.ts"
import { blockIdPlugin, createPaperDoc, cvSchema, letterSchema } from "./schema.ts"

function counter() {
  let n = 0
  return () => `b${++n}`
}

function ids(doc: Node): string[] {
  const out: string[] = []
  doc.descendants((node) => {
    if ("id" in node.attrs) out.push(node.attrs.id as string)
  })
  return out
}

const unique = (list: string[]) => list.every((id) => id) && new Set(list).size === list.length

/** A CV with one experience entry and two bullets, every block id fixed. */
function sampleCv(): Node {
  const s = cvSchema
  const n = s.nodes
  const para = (id: string, text: string) => n.paragraph!.create({ id }, s.text(text))
  return n.doc!.create(null, [
    n.header!.create({ id: "h" }, [
      n.name!.create({ id: "name" }, s.text("Linh Nguyen")),
      n.contact!.create({ id: "contact" }, s.text("Marketing  |  Ho Chi Minh City")),
    ]),
    n.section!.create({ id: "sec", kind: "experience" }, [
      n.sectionTitle!.create({ id: "st" }, s.text("EXPERIENCE")),
      n.entry!.create({ id: "en" }, [
        n.entryTitle!.create({ id: "et" }, s.text("Marketing Intern, Lumière")),
        n.entryDate!.create({ id: "ed" }, s.text("2025")),
        n.list!.create({ id: "ls" }, [
          n.listItem!.create({ id: "li1" }, para("p1", "Ran 12 social campaigns.")),
          n.listItem!.create({ id: "li2" }, para("p2", "Grew followers by 38%.")),
        ]),
      ]),
    ]),
  ])
}

function stateOf(doc: Node) {
  return EditorState.create({ doc, plugins: [blockIdPlugin(counter())] })
}

function posOfText(doc: Node, text: string): number {
  let found = -1
  doc.descendants((node, pos) => {
    if (found < 0 && node.isText && node.text?.includes(text)) found = pos + node.text.indexOf(text)
    return found < 0
  })
  return found
}

describe("block ids", () => {
  it("gives every block a unique id on create", () => {
    for (const kind of ["cv", "letter"] as const) {
      const doc = createPaperDoc(kind, counter())
      doc.check()
      expect(unique(ids(doc))).toBe(true)
    }
    expect(ids(createPaperDoc("cv", counter()))).toHaveLength(19)
  })

  it("gives the second half of a split paragraph and list item new ids", () => {
    const state = stateOf(sampleCv())
    const at = posOfText(state.doc, "social")
    const tr = state.tr.setSelection(TextSelection.create(state.doc, at)).split(at, 2)
    const next = state.apply(tr)
    const after = ids(next.doc)
    expect(unique(after)).toBe(true)
    expect(after).toHaveLength(ids(state.doc).length + 2)
    expect(after.slice(0, 9)).toEqual(["h", "name", "contact", "sec", "st", "en", "et", "ed", "ls"])
    expect(after).toContain("li1")
    expect(after).toContain("p1")
  })

  it("renames pasted copies and keeps the ids of blocks the person did not touch", () => {
    const state = stateOf(sampleCv())
    const list = state.doc.child(1).child(1).child(2)
    const listStart = posOfText(state.doc, "Ran") - 3
    const copied = state.doc.slice(listStart, listStart + list.nodeSize)
    const before = ids(state.doc)
    const tr = state.tr.replace(listStart, listStart, copied)
    const next = state.apply(tr)
    const after = ids(next.doc)
    expect(unique(after)).toBe(true)
    expect(after).toHaveLength(before.length + 5)
    for (const id of before) expect(after).toContain(id)
  })

  it("gives a paragraph typed with no id one", () => {
    const state = EditorState.create({
      doc: letterSchema.nodes.doc!.create(null, letterSchema.nodes.paragraph!.create({ id: "p" })),
      plugins: [blockIdPlugin(counter())],
    })
    const next = state.apply(
      state.tr.insert(state.doc.content.size, letterSchema.nodes.paragraph!.create()),
    )
    expect(ids(next.doc)).toEqual(["p", "b1"])
  })

  it("remaps every id on duplicate and keeps the text", () => {
    const doc = sampleCv()
    const copy = cvSchema.nodeFromJSON(remapBlockIds(doc.toJSON(), counter()))
    expect(copy.textContent).toBe(doc.textContent)
    expect(ids(copy).filter((id) => ids(doc).includes(id))).toEqual([])
    expect(unique(ids(copy))).toBe(true)
  })
})
