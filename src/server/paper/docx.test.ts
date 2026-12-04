import { inflateRawSync } from "node:zlib"
import { describe, expect, test } from "vitest"
import type { PaperDocJson } from "../../domain/paper/json.ts"
import { paperDocx } from "./docx.ts"
import { G1C_CORPUS } from "./fixtures/g1c-corpus.ts"

/** One file out of a zip, read from its central directory. */
function unzip(zip: Buffer, name: string): string {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  let at = zip.readUInt32LE(end + 16)
  for (let i = zip.readUInt16LE(end + 10); i > 0; i--) {
    const nameLength = zip.readUInt16LE(at + 28)
    const local = zip.readUInt32LE(at + 42)
    if (zip.toString("utf8", at + 46, at + 46 + nameLength) === name) {
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
      const data = zip.subarray(start, start + zip.readUInt32LE(at + 20))
      return (zip.readUInt16LE(at + 10) === 8 ? inflateRawSync(data) : data).toString("utf8")
    }
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32)
  }
  throw new Error(`${name} not in the zip`)
}

const count = (xml: string, pattern: RegExp) => xml.match(pattern)?.length ?? 0
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }
const textOf = (xml: string) =>
  [...xml.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)]
    .map((m) => (m[1] ?? "").replace(/&(\w+);/g, (_, name: string) => ENTITIES[name] ?? ""))
    .join("")

describe("Word export", () => {
  test.each(G1C_CORPUS.slice(0, 6).map((cv) => [cv.id, cv] as const))(
    "%s has headings, bullets, links and each date after its title",
    async (_, cv) => {
      const zip = Buffer.from(await paperDocx("cv", cv.doc, cv.id))
      const xml = unzip(zip, "word/document.xml")
      const styles = unzip(zip, "word/styles.xml")
      const rels = unzip(zip, "word/_rels/document.xml.rels")

      expect(styles).toContain('<w:name w:val="heading 1"/>')
      expect(count(xml, /<w:pStyle w:val="Heading1"\/>/g)).toBe(1)
      expect(count(xml, /<w:pStyle w:val="Heading2"\/>/g)).toBe(cv.sections)
      expect(count(xml, /<w:pStyle w:val="Heading3"\/>/g)).toBe(cv.entries)
      expect(count(xml, /<w:numPr>/g)).toBe(cv.bullets)
      expect(count(xml, /<w:hyperlink /g)).toBe(cv.links.length)
      for (const href of cv.links)
        expect(rels).toContain(`Target="${href.replaceAll("&", "&amp;")}"`)

      const headings = xml
        .split("</w:p>")
        .filter((p) => p.includes('<w:pStyle w:val="Heading3"/>'))
        .map(textOf)
      const entries = (cv.doc.content ?? []).flatMap((s) =>
        (s.content ?? []).filter((c) => c.type === "entry"),
      )
      const text = (node: PaperDocJson | undefined) =>
        (node?.content ?? []).map((t) => t.text).join("")
      expect(headings).toEqual(
        entries.map((e) => `${text(e.content?.[0])} ${text(e.content?.[1])}`),
      )
    },
  )

  test("pending Coach insertions stay out and pending deletions stay in", async () => {
    const doc: PaperDocJson = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Wrote " },
            { type: "text", text: "three", marks: [{ type: "deletion" }] },
            { type: "text", text: "3", marks: [{ type: "insertion" }] },
            { type: "text", text: " scripts" },
          ],
        },
      ],
    }
    const xml = unzip(Buffer.from(await paperDocx("letter", doc, "Letter")), "word/document.xml")
    expect(textOf(xml)).toBe("Wrote three scripts")
  })
})
