import type { Node } from "prosemirror-model"
import { describe, expect, it } from "vitest"
import {
  COACH_OP_INPUTS,
  type CoachOp,
  type OpContext,
  applyCoachOp,
  changedText,
  diffWords,
  indexBlocks,
  keptText,
  keptView,
  pendingChanges,
  resolveChange,
} from "./ops.ts"
import { cvSchema } from "./schema.ts"

const t = (text: string) => ({ type: "text", text })
const para = (id: string, text: string) => ({
  type: "paragraph",
  attrs: { id },
  content: [t(text)],
})
const item = (id: string, text: string) => ({
  type: "listItem",
  attrs: { id },
  content: [para(`${id}p`, text)],
})

/** Linh's CV: one role with three bullets, then a skills paragraph. */
export function sampleCv(): Node {
  return cvSchema.nodeFromJSON({
    type: "doc",
    content: [
      {
        type: "header",
        attrs: { id: "hdr" },
        content: [
          { type: "name", attrs: { id: "name" }, content: [t("Linh Nguyen")] },
          { type: "contact", attrs: { id: "contact" }, content: [t("Ho Chi Minh City")] },
        ],
      },
      {
        type: "section",
        attrs: { id: "exp", kind: "experience" },
        content: [
          { type: "sectionTitle", attrs: { id: "expT" }, content: [t("EXPERIENCE")] },
          {
            type: "entry",
            attrs: { id: "role" },
            content: [
              { type: "entryTitle", attrs: { id: "roleT" }, content: [t("Marketing Intern")] },
              { type: "entryDate", attrs: { id: "roleD" }, content: [t("2025")] },
              {
                type: "list",
                attrs: { id: "bullets" },
                content: [
                  item("b1", "Wrote three short videos a week for TikTok."),
                  item("b2", "Ran 12 social campaigns."),
                  item("b3", "Grew followers by 38% in four months."),
                ],
              },
            ],
          },
          para("skills", "Figma, SQL, Canva"),
        ],
      },
    ],
  })
}

const ctx = (changeId = "c1", runId = "r1"): OpContext => {
  let n = 0
  return { changeId, runId, newId: () => `${changeId}-new-${n++}` }
}

const PAPER = "5d1f6c1e-0000-4000-8000-000000000001"

function apply(doc: Node, op: CoachOp, context = ctx()): Node {
  const res = applyCoachOp(doc, op, context)
  if (!res.ok) throw new Error(JSON.stringify(res.error))
  return res.value.tr.doc
}

const textOf = (doc: Node, id: string) => keptText(indexBlocks(doc).get(id)!.node)
const changedOf = (doc: Node, id: string) => changedText(indexBlocks(doc).get(id)!.node)

describe("replace_text", () => {
  const op: CoachOp = {
    op: "replace_text",
    paperId: PAPER,
    blockId: "b1p",
    expect: "Wrote three short videos a week for TikTok.",
    replace: "Wrote 3 short videos a week for TikTok.",
  }

  it("strikes the removed word and marks the new one, word by word", () => {
    const doc = apply(sampleCv(), op)
    const para = indexBlocks(doc).get("b1p")!.node
    const marked = (name: string) => {
      const out: string[] = []
      para.forEach((n) => {
        if (n.marks.some((m) => m.type.name === name)) out.push(n.text ?? "")
      })
      return out
    }
    expect(marked("deletion")).toEqual(["three"])
    expect(marked("insertion")).toEqual(["3"])
    expect(keptText(para)).toBe(op.expect)
    expect(changedText(para)).toBe(op.replace)
    expect(pendingChanges(doc)).toEqual([
      { changeId: "c1", runId: "r1", kind: "text", blockId: "b1p" },
    ])
  })

  it("Undo restores the text and Keep yields the replacement", () => {
    const doc = apply(sampleCv(), op)
    const undone = resolveChange(doc, "c1", "undo")
    const kept = resolveChange(doc, "c1", "keep")
    if (!undone.ok || !kept.ok) throw new Error("not resolved")
    expect(undone.value.doc.eq(sampleCv())).toBe(true)
    expect(textOf(kept.value.doc, "b1p")).toBe(op.replace)
    expect(pendingChanges(kept.value.doc)).toEqual([])
    expect(resolveChange(undone.value.doc, "c1", "keep")).toEqual({
      ok: false,
      error: "already_resolved",
    })
  })

  it("refuses out_of_date with the current text", () => {
    const res = applyCoachOp(sampleCv(), { ...op, expect: "Wrote two videos." }, ctx())
    expect(res).toEqual({
      ok: false,
      error: { code: "out_of_date", current: "Wrote three short videos a week for TikTok." },
    })
  })

  it("refuses no_such_block for an unknown id and for a container", () => {
    expect(applyCoachOp(sampleCv(), { ...op, blockId: "nope" }, ctx())).toMatchObject({
      ok: false,
      error: { code: "no_such_block", id: "nope" },
    })
    expect(applyCoachOp(sampleCv(), { ...op, blockId: "b1" }, ctx())).toMatchObject({
      ok: false,
      error: { code: "no_such_block" },
    })
  })

  it("refuses text that is not NFC", () => {
    const res = applyCoachOp(sampleCv(), { ...op, replace: "Việt" }, ctx())
    expect(res).toEqual({ ok: false, error: { code: "not_nfc" } })
  })

  it("refuses a second run on a block with a pending change", () => {
    const doc = apply(sampleCv(), op)
    const res = applyCoachOp(doc, { ...op, replace: "Wrote short videos." }, ctx("c2", "r2"))
    expect(res).toEqual({ ok: false, error: { code: "pending_change", changeId: "c1" } })
  })

  it("lets a second op of the same run replace the first", () => {
    const doc = apply(sampleCv(), op)
    const res = applyCoachOp(doc, { ...op, replace: "Wrote 3 videos a week." }, ctx("c2", "r1"))
    if (!res.ok) throw new Error(res.error.code)
    expect(res.value.replaced).toEqual(["c1"])
    expect(changedOf(res.value.tr.doc, "b1p")).toBe("Wrote 3 videos a week.")
    expect(pendingChanges(res.value.tr.doc).map((c) => c.changeId)).toEqual(["c2"])
  })

  it("marks the name line, which allows no other marks", () => {
    const doc = apply(sampleCv(), {
      op: "replace_text",
      paperId: PAPER,
      blockId: "name",
      expect: "Linh Nguyen",
      replace: "Nguyen Linh",
    })
    expect(changedOf(doc, "name")).toBe("Nguyen Linh")
    expect(textOf(doc, "name")).toBe("Linh Nguyen")
  })
})

describe("block ops", () => {
  it("inserts a bullet as a pending block and Undo removes it", () => {
    const doc = apply(sampleCv(), {
      op: "insert_block",
      paperId: PAPER,
      after: "b2",
      block: { kind: "listItem", style: "normal", text: "Led a team of 4." },
    })
    expect(pendingChanges(doc)).toEqual([
      { changeId: "c1", runId: "r1", kind: "insert", blockId: "c1-new-0" },
    ])
    expect(textOf(doc, "bullets")).not.toContain("Led a team")
    expect(changedOf(doc, "bullets")).toContain("Led a team of 4.")
    expect(keptView(doc).eq(sampleCv())).toBe(true)
  })

  it("refuses an insert the schema does not allow there", () => {
    const res = applyCoachOp(
      sampleCv(),
      {
        op: "insert_block",
        paperId: PAPER,
        after: "skills",
        block: { kind: "listItem", style: "normal", text: "Python" },
      },
      ctx(),
    )
    expect(res).toMatchObject({ ok: false, error: { code: "schema" } })
  })

  it("deletes a paragraph that sits directly in a section", () => {
    const doc = apply(sampleCv(), {
      op: "delete_block",
      paperId: PAPER,
      target: "skills",
      expect: "Figma, SQL, Canva",
    })
    expect(pendingChanges(doc)[0]).toMatchObject({ kind: "delete", blockId: "skills" })
    const kept = resolveChange(doc, "c1", "keep")
    if (!kept.ok) throw new Error(kept.error)
    expect(indexBlocks(kept.value.doc).has("skills")).toBe(false)
  })

  it("moves a bullet to the top and Undo puts it back", () => {
    const doc = apply(sampleCv(), {
      op: "move_block",
      paperId: PAPER,
      target: "b3",
      after: "b1",
    })
    expect(textOf(doc, "bullets").split("\n")[1]).toBe("Grew followers by 38% in four months.")
    const undone = resolveChange(doc, "c1", "undo")
    if (!undone.ok) throw new Error(undone.error)
    expect(undone.value.doc.eq(sampleCv())).toBe(true)
  })

  it("allows one pending structural change per list", () => {
    const doc = apply(sampleCv(), { op: "move_block", paperId: PAPER, target: "b3", after: "b1" })
    const res = applyCoachOp(
      doc,
      { op: "delete_block", paperId: PAPER, target: "b2", expect: "Ran 12 social campaigns." },
      ctx("c2"),
    )
    expect(res).toMatchObject({ ok: false, error: { code: "pending_change" } })
  })

  it("never deletes the last item of a list", () => {
    let doc = sampleCv()
    for (const id of ["b1", "b2"]) {
      const res = applyCoachOp(
        doc,
        { op: "delete_block", paperId: PAPER, target: id, expect: textOf(doc, id) },
        ctx(`del-${id}`),
      )
      if (!res.ok) throw new Error(res.error.code)
      const kept = resolveChange(res.value.tr.doc, `del-${id}`, "keep")
      if (!kept.ok) throw new Error(kept.error)
      doc = kept.value.doc
    }
    const res = applyCoachOp(
      doc,
      { op: "delete_block", paperId: PAPER, target: "b3", expect: textOf(doc, "b3") },
      ctx("last"),
    )
    expect(res).toMatchObject({ ok: false, error: { code: "schema" } })
  })
})

describe("the op schemas", () => {
  it("refuse extra keys, empty text and unknown block kinds", () => {
    expect(
      COACH_OP_INPUTS.replace_text.safeParse({
        paperId: PAPER,
        blockId: "b1p",
        expect: "a",
        replace: "b",
        op: "replace_text",
      }).success,
    ).toBe(false)
    expect(
      COACH_OP_INPUTS.insert_block.safeParse({
        paperId: PAPER,
        after: "b1",
        block: { kind: "listItem", style: "normal", text: "" },
      }).success,
    ).toBe(false)
    expect(
      COACH_OP_INPUTS.insert_block.safeParse({
        paperId: PAPER,
        after: "b1",
        block: { kind: "section", style: "normal", text: "x" },
      }).success,
    ).toBe(false)
  })
})

describe("diffWords", () => {
  it("reads a rewritten phrase as one deletion and one insertion", () => {
    expect(
      diffWords(
        "Helped with the club newsletter every week.",
        "Wrote the club's weekly newsletter for 1,200 students.",
      ),
    ).toEqual([
      { from: 0, to: 20, text: "Wrote the club's weekly" },
      { from: 32, to: 43, text: "for 1,200 students." },
    ])
  })

  it("keeps the spaces and replaces only the changed word", () => {
    expect(diffWords("Wrote three videos", "Wrote 3 videos")).toEqual([
      { from: 6, to: 11, text: "3" },
    ])
  })
})
