import { readFileSync } from "node:fs"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { UserId } from "../../domain/ids.ts"
import { PaperId } from "../../domain/paper/ids.ts"
import type { StructuredCall } from "../coach/anthropic.ts"
import { fakeClient } from "../coach/fake.ts"
import { type Database, openDatabase } from "../db/client.ts"
import { usageLedger } from "../db/schema/coach.ts"
import { userRead } from "../db/user-tx.ts"
import { fakeImport } from "./import-fake.ts"
import { htmlLines } from "./import-text.ts"
import { type ImportOutput, guardImport, importCv, importLines } from "./import.ts"
import { readPaper } from "./papers.ts"

const PDF = "application/pdf" as const
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document" as const
const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`../../../tests/fixtures/import/${name}`, import.meta.url)))

let database: Database
const linh = UserId.parse("9c0d1e2f-3a4b-4c5d-8e6f-7a8b9c0d1e2f")

beforeAll(async () => {
  database = openDatabase()
  await database.migrate()
})
afterAll(() => database.close())

/** Every text node of a ProseMirror JSON document, in order. */
function texts(node: { text?: string; content?: readonly unknown[] }): string[] {
  return [
    ...(node.text ? [node.text] : []),
    ...(node.content ?? []).flatMap((c) => texts(c as typeof node)),
  ]
}

const SOURCE = [
  "Linh Nguyen",
  "linh@example.test | 0901 234 567",
  "Experience",
  "Marketing intern, Kite Studio 06/2025 – 08/2025",
  "• Wrote 12 posts for the studio's social",
  "channels",
  "Page 1 of 2",
]

const honest: ImportOutput = {
  header: {
    name: { text: "Linh Nguyen", lines: [1] },
    contact: [
      { text: "linh@example.test", lines: [2] },
      { text: "0901 234 567", lines: [2] },
    ],
  },
  sections: [
    {
      kind: "experience",
      title: { text: "Experience", lines: [3] },
      children: [
        {
          type: "entry",
          title: { text: "Marketing intern, Kite Studio", lines: [4] },
          date: { text: "06/2025 – 08/2025", lines: [4] },
          blocks: [
            {
              type: "bullet",
              text: "Wrote 12 posts for the studio's social channels",
              lines: [5, 6],
            },
          ],
        },
      ],
    },
  ],
  unplaced: [{ line: 7, reason: "page number" }],
}

describe("guardImport", () => {
  it("places every line it can and lists the rest with the file's own text", () => {
    const { doc, unplaced } = guardImport(honest, SOURCE)
    expect(texts(doc)).toEqual([
      "Linh Nguyen",
      "linh@example.test | 0901 234 567",
      "Experience",
      "Marketing intern, Kite Studio",
      "\u200206/2025 – 08/2025",
      "Wrote 12 posts for the studio's social channels",
    ])
    expect(unplaced).toEqual([{ line: 7, text: "Page 1 of 2" }])
    const styles = (doc.content ?? []).map((n) => n.attrs?.style ?? n.type)
    expect(styles).toEqual(["title", "subtitle", "h1", "h3", "list"])
  })

  it("moves the line behind an invented bullet to unplaced and keeps the invention out", () => {
    const invented = structuredClone(honest)
    const entry = invented.sections[0]!.children[0]!
    if (entry.type !== "entry") throw new Error("entry")
    entry.blocks = [{ type: "bullet", text: "Led a team of 40 engineers at Google", lines: [5, 6] }]
    const { doc, unplaced } = guardImport(invented, SOURCE)
    expect(texts(doc).join(" ")).not.toContain("Led a team")
    expect(unplaced).toEqual([
      { line: 5, text: "• Wrote 12 posts for the studio's social" },
      { line: 6, text: "channels" },
      { line: 7, text: "Page 1 of 2" },
    ])
    expect(JSON.stringify(unplaced)).not.toContain("Led a team")
  })

  it("drops a reworded field and an invented contact, and accepts NFD and wrapped text", () => {
    const output = structuredClone(honest)
    output.header.name = { text: "Linh Nguyen".normalize("NFD"), lines: [1] }
    output.header.contact.push({ text: "linkedin.com/in/linh", lines: [] })
    output.sections[0]!.title = { text: "Work history", lines: [3] }
    const { doc, unplaced } = guardImport(output, SOURCE)
    expect(texts(doc)).toContain("Linh Nguyen")
    expect(texts(doc).join(" ")).not.toMatch(/linkedin|Work history/)
    expect(unplaced.map((u) => u.line)).toEqual([3, 7])
  })

  it("lists a line the model left out of both places", () => {
    const output = structuredClone(honest)
    output.header.contact = []
    output.unplaced = []
    expect(guardImport(output, SOURCE).unplaced.map((u) => u.line)).toEqual([2, 7])
  })
})

describe("importLines", () => {
  it("reads both pages of a PDF", async () => {
    const lines = await importLines(PDF, fixture("old-cv.pdf"))
    expect(lines).toContain("Linh Nguyen")
    expect(lines).toContain("Page 1 of 2")
    expect(lines).toContain("Page 2 of 2")
    expect(lines?.some((l) => l.includes("Foreign Trade University"))).toBe(true)
  })

  it("reads a Word file with its list items marked", async () => {
    const lines = await importLines(DOCX, fixture("old-cv.docx"))
    expect(lines).toContain("• Wrote 12 posts for the studio's social channels")
    expect(lines).toContain("Skills")
  })

  it("reads a broken file as null", async () => {
    expect(await importLines(PDF, new TextEncoder().encode("%PDF-1.4 nothing"))).toBeNull()
  })

  it("splits mammoth HTML into lines", () => {
    expect(htmlLines("<h1>A &amp; B</h1><ul><li>One</li><li>Two</li></ul><p>x<br />y</p>")).toEqual(
      ["A & B", "• One", "• Two", "x", "y"],
    )
  })
})

describe("importCv", () => {
  const file = (importId: string, name = "old-cv.pdf") => ({
    importId,
    name: `Linh ${name}`,
    mediaType: name.endsWith(".pdf") ? PDF : DOCX,
    bytes: fixture(name),
  })
  const ledger = () =>
    database.db
      .select()
      .from(usageLedger)
      .where(and(eq(usageLedger.userId, linh), eq(usageLedger.purpose, "import")))

  it("makes a Paper from a 2-page PDF, lists unplaced lines and replays a repeat", async () => {
    const importId = crypto.randomUUID()
    const before = (await ledger()).length
    const first = await importCv({ db: database.db, model: fakeClient() }, linh, file(importId))
    if (first.kind !== "imported") throw new Error(first.kind)
    expect(first.unplaced.map((u) => u.text)).toEqual([
      "Curriculum vitae",
      "Page 1 of 2",
      "Page 2 of 2",
    ])
    const paper = await readPaper(userRead(database.db, linh), PaperId.parse(first.paperId))
    expect(paper?.title).toBe("Linh old-cv")
    const words = texts(paper!.doc)
    expect(words).toContain("Marketing intern, Kite Studio")
    expect(words).toContain("Canva, Excel, English (IELTS 7.0), Vietnamese")

    let calls = 0
    const counting = fakeClient({
      import: (call: StructuredCall) => {
        calls++
        return fakeImport(call)
      },
    })
    const again = await importCv({ db: database.db, model: counting }, linh, file(importId))
    expect(again).toEqual(first)
    expect(calls).toBe(0)
    expect((await ledger()).length).toBe(before + 1)
  })

  it("makes a Paper from a Word file", async () => {
    const res = await importCv(
      { db: database.db, model: fakeClient() },
      linh,
      file(crypto.randomUUID(), "old-cv.docx"),
    )
    if (res.kind !== "imported") throw new Error(res.kind)
    expect(res.unplaced.map((u) => u.text)).toEqual(["Curriculum vitae"])
    const paper = await readPaper(userRead(database.db, linh), PaperId.parse(res.paperId))
    expect(texts(paper!.doc)).toContain("Wrote 12 posts for the studio's social channels")
  })

  it("keeps an inventing model's text off the Paper", async () => {
    const inventing = fakeClient({
      import: (call: StructuredCall) => {
        const out = fakeImport(call)
        out.sections[0]!.children.push({ type: "paragraph", text: "Won a Nobel prize", lines: [5] })
        return out
      },
    })
    const res = await importCv(
      { db: database.db, model: inventing },
      linh,
      file(crypto.randomUUID()),
    )
    if (res.kind !== "imported") throw new Error(res.kind)
    const paper = await readPaper(userRead(database.db, linh), PaperId.parse(res.paperId))
    expect(texts(paper!.doc).join(" ")).not.toContain("Nobel")
    expect(JSON.stringify(res)).not.toContain("Nobel")
  })

  it("reads an unreadable file as unreadable without calling the model", async () => {
    let calls = 0
    const model = fakeClient({ import: () => (calls++, {}) })
    const res = await importCv({ db: database.db, model }, linh, {
      importId: crypto.randomUUID(),
      name: "broken.pdf",
      mediaType: PDF,
      bytes: new TextEncoder().encode("%PDF-1.4 nothing"),
    })
    expect(res).toEqual({ kind: "unreadable" })
    expect(calls).toBe(0)
  })

  it("fails a reply that breaks the schema", async () => {
    const model = fakeClient({ import: () => ({ header: "Linh" }) })
    const res = await importCv({ db: database.db, model }, linh, file(crypto.randomUUID()))
    expect(res).toEqual({ kind: "failed" })
  })
})
