import { describe, expect, it } from "vitest"
import { G1C_CORPUS } from "./fixtures/g1c-corpus.ts"
import { printDocument } from "./print.ts"

describe("printDocument", () => {
  // A no-break space in the print HTML reaches the PDF's text layer, where readers copy it as
  // U+00A0 and ATS parsers split or drop the word. Marker fills use plain spaces.
  it("never emits a no-break space, including in list marker fills", () => {
    const printed = G1C_CORPUS.map((cv) => printDocument("cv", cv.doc, cv.id))
    expect(printed.some((html) => html.includes('class="p-fill"'))).toBe(true)
    expect(printed.filter((html) => html.includes(" ") || html.includes("&nbsp;"))).toEqual([])
  })
})
