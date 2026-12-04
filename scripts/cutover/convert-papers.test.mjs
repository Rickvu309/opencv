import { Node } from "prosemirror-model"
import { Transform } from "prosemirror-transform"
import { describe, expect, it } from "vitest"
import { isNfcDoc, parsePaperDoc } from "../../src/domain/paper/schema.ts"
import { convertPaper, headDocV1, paperText, v1Schema, v1Text } from "./convert-papers.mjs"
import { corpus, v1DocFromCorpus } from "./seed-v1.mjs"

const fixtures = corpus()
const v1Doc = v1DocFromCorpus

const expectedText = (fixture) =>
  fixture.blocks
    .flatMap((b) => (b.kind === "table" ? b.rows.flat() : b.text ? [b.text] : []))
    .join(" ")
    .normalize("NFC")
    .replace(/\s+/gu, " ")
    .trim()

describe("convert-papers on the archive/v1 Paper corpus", () => {
  it("has the ten English and ten Vietnamese CV fixtures", () => {
    expect(fixtures.map((f) => f.id)).toEqual([
      ...Array.from({ length: 10 }, (_, i) => `en-${String(i + 1).padStart(2, "0")}`),
      ...Array.from({ length: 10 }, (_, i) => `vi-${String(i + 1).padStart(2, "0")}`),
    ])
  })

  for (const fixture of fixtures) {
    for (const kind of ["cv", "letter"]) {
      it(`${fixture.id} as a ${kind} loses no text`, () => {
        const old = v1Doc(fixture)
        const { doc, fellBack } = convertPaper(kind, old, `paper-${fixture.id}`)
        expect(fellBack).toBe(false)
        const parsed = parsePaperDoc(kind, doc)
        expect(parsed.ok).toBe(true)
        expect(paperText(doc)).toBe(v1Text(old))
        expect(paperText(doc)).toBe(expectedText(fixture))
      })
    }
  }

  it("maps a CV's title, sections, entries, lists and links into place", () => {
    const fixture = fixtures.find((f) => f.id === "vi-01")
    const { doc } = convertPaper("cv", v1Doc(fixture), "paper-vi-01")
    const [header, ...sections] = doc.content
    expect(header.content[0].content[0].text).toBe("Đỗ Ánh Tuyền")
    expect(header.content[1].content[0].text).toBe("Chuyên viên thiết kế dịch vụ")
    expect(sections.map((s) => s.content[0].content?.[0].text)).toContain("Kinh nghiệm")
    expect(sections.find((s) => s.content[0].content?.[0].text === "Kinh nghiệm").attrs.kind).toBe(
      "experience",
    )
    const entry = sections.flatMap((s) => s.content).find((n) => n.type === "entry")
    expect(entry.content[0].content[0].text).toBe("Xưởng Thềm Sương")
    expect(entry.content[1].content[0].text).toBe("2022 - Hiện tại")
    const list = entry.content.find((n) => n.type === "list")
    expect(list.attrs.style).toBe("bullet")
    expect(list.content.map((item) => item.attrs.indent)).toEqual([0, 1, 0])
    const link = JSON.stringify(doc).includes('"href":"https://example.com/paper-corpus/vi-01"')
    expect(link).toBe(true)
  })

  it("stores decomposed Vietnamese as NFC with the same text", () => {
    const fixture = fixtures.find((f) => f.id === "vi-02")
    const old = v1Doc(fixture, (t) => t.normalize("NFD"))
    expect(v1Text(old)).toBe(expectedText(fixture))
    const { doc } = convertPaper("cv", old, "paper-nfd")
    expect(isNfcDoc(Node.fromJSON(parsePaperDoc("cv", doc).value.type.schema, doc))).toBe(true)
    expect(paperText(doc)).toBe(expectedText(fixture))
  })

  it("keeps the text under marks it drops and splits paragraphs at hard breaks", () => {
    const old = {
      type: "doc",
      attrs: { schema: 1, template: "letter", page: {} },
      content: [
        {
          type: "text_block",
          attrs: {
            id: "a",
            kind: "paragraph",
            list: null,
            level: 0,
            align: "justify",
            lineSpacing: 1.4,
            keepWithNext: null,
            rightTabMpt: null,
          },
          content: [
            {
              type: "text",
              text: "Kính gửi ",
              marks: [{ type: "bold" }, { type: "color", attrs: { value: "#ff0000" } }],
            },
            {
              type: "text",
              text: "anh Minh",
              marks: [
                { type: "font", attrs: { family: "Carlito" } },
                { type: "size", attrs: { mpt: 12_000 } },
              ],
            },
            { type: "hard_break" },
            { type: "text", text: "Hà Nội" },
          ],
        },
        { type: "divider", attrs: { id: "d" } },
        {
          type: "text_block",
          attrs: {
            id: "b",
            kind: "paragraph",
            list: "bullet",
            level: 7,
            align: "left",
            lineSpacing: null,
            keepWithNext: null,
            rightTabMpt: null,
          },
          content: [{ type: "text", text: "Mục sâu" }],
        },
      ],
    }
    Node.fromJSON(v1Schema, old).check()
    const { doc, dropped } = convertPaper("letter", old, "paper-marks")
    expect(parsePaperDoc("letter", doc).ok).toBe(true)
    expect(paperText(doc)).toBe("Kính gửi anh Minh Hà Nội Mục sâu")
    expect(dropped).toMatchObject({ mark: 3, divider: 1, indent: 1 })
    const [first, second] = doc.content
    expect(first.content[0]).toEqual({ type: "text", text: "Kính gửi ", marks: [{ type: "bold" }] })
    expect(first.attrs).toMatchObject({ align: "justify", spacing: 1.5 })
    expect(second.content[0].text).toBe("Hà Nội")
  })

  it("converts a CV with no title or headings without losing text", () => {
    const old = {
      type: "doc",
      attrs: { schema: 1, template: "classic", page: {} },
      content: [
        {
          type: "text_block",
          attrs: {
            id: "a",
            kind: "paragraph",
            list: "numbered",
            level: 0,
            align: "left",
            lineSpacing: null,
            keepWithNext: null,
            rightTabMpt: null,
          },
          content: [{ type: "text", text: "Một" }],
        },
        {
          type: "text_block",
          attrs: {
            id: "b",
            kind: "subheading",
            list: null,
            level: 0,
            align: "left",
            lineSpacing: null,
            keepWithNext: null,
            rightTabMpt: null,
          },
          content: [{ type: "text", text: "Không có ngày" }],
        },
        { type: "page_break", attrs: { id: "p" } },
      ],
    }
    const { doc, fellBack } = convertPaper("cv", old, "paper-bare")
    expect(fellBack).toBe(false)
    expect(parsePaperDoc("cv", doc).ok).toBe(true)
    expect(paperText(doc)).toBe("Một Không có ngày")
  })

  it("replays the step log after the snapshot, as the old app showed the Paper", () => {
    const snapshot = v1Doc(fixtures.find((f) => f.id === "vi-03"))
    const tr = new Transform(Node.fromJSON(v1Schema, snapshot))
    tr.insert(1, v1Schema.text("Thành phố Hồ Chí Minh, "))
    const head = headDocV1(snapshot, [{ from: 0, steps: tr.steps.map((s) => s.toJSON()) }])
    expect(v1Text(head).startsWith("Thành phố Hồ Chí Minh, ")).toBe(true)
    const { doc } = convertPaper("cv", head, "paper-replayed")
    expect(paperText(doc)).toBe(v1Text(head))
    expect(() =>
      headDocV1(snapshot, [
        { from: 0, steps: [{ stepType: "replace", from: 99_999, to: 99_999 }] },
      ]),
    ).toThrow()
  })
})
