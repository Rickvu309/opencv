import { execFileSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, describe, expect, test } from "vitest"
import { FONT_FACES, FONT_MENU } from "../../web/ui/fonts/fonts.ts"
import { type CorpusCv, G1C_CORPUS } from "./fixtures/g1c-corpus.ts"
import { misreadings, READERS, readersInstalled, readPdf } from "./fixtures/readers.ts"
import { vietnamesePangram } from "./fixtures/vietnamese-pangram.ts"
import { CHROMIUM_ARGS, chromiumPool } from "./pdf.ts"
import { printDocument } from "./print.ts"
import { verdictOf } from "./verdict.ts"

const run = (cmd: string, args: string[]) => execFileSync(cmd, args, { encoding: "utf8" })

test("the PDF worker launches Chromium with font hinting off", () => {
  expect(CHROMIUM_ARGS).toContain("--font-render-hinting=none")
})

// CI installs Chromium, poppler and pdfminer.six for this file. A laptop without them skips it.
describe.skipIf(!readersInstalled && !process.env.CI)("PDF export", () => {
  const chromium = chromiumPool({ size: 2 })
  const dir = mkdtempSync(join(tmpdir(), "oc12-pdf-"))
  afterAll(async () => {
    await chromium.close()
    rmSync(dir, { recursive: true, force: true })
  })

  /** Prints one CV and returns every way a reader or a link fails it. */
  async function exportProblems(cv: CorpusCv, name: string) {
    const html = printDocument("cv", cv.doc, cv.id)
    const { bytes } = await chromium.pdf(html)
    const file = join(dir, `${cv.id}.pdf`)
    writeFileSync(file, bytes)
    const { texts, uris } = await readPdf(file)
    const problems = READERS.flatMap((reader) =>
      misreadings(texts[reader], cv.words).map((p) => `${name}, ${reader}: ${p}`),
    )
    const raw = Buffer.from(bytes).toString("latin1")
    for (const href of cv.links)
      if (!raw.includes(`/URI (${href})`) || !uris.includes(href))
        problems.push(`${name}: no link to ${href}`)
    return { file, problems }
  }

  test("every G1c CV reads back in order in all three readers, and its page count equals the fit verdict", {
    timeout: 300_000,
  }, async () => {
    const rows = await Promise.all(
      G1C_CORPUS.map(async (cv) => {
        const verdict = verdictOf(await chromium.measure(printDocument("cv", cv.doc, cv.id)), 1)
        const { file, problems } = await exportProblems(cv, cv.id)
        const fonts = run("pdffonts", [file]).trim().split("\n").slice(2)
        if (!fonts.every((row) => / yes yes yes /.test(row) && !row.includes("Type 3")))
          problems.push(`${cv.id}: a font is not embedded as a subset with a ToUnicode map`)
        const pages = Number(/^Pages:\s+(\d+)/m.exec(run("pdfinfo", [file]))?.[1])
        if (pages !== verdict.pages)
          problems.push(`${cv.id}: ${pages} pages, verdict ${verdict.pages}`)
        if (verdict.fits !== (pages === 1))
          problems.push(`${cv.id}: fits is ${verdict.fits} on ${pages} pages`)
        return { pages, problems }
      }),
    )
    expect(rows.flatMap((r) => r.problems)).toEqual([])
    expect(rows.length).toBe(30)
    expect(rows.filter((r) => r.pages === 1).length).toBeGreaterThan(5)
    expect(rows.filter((r) => r.pages > 1).length).toBeGreaterThan(5)
  })

  test("every Font menu face prints every Vietnamese letter so all three readers read it back", {
    timeout: 300_000,
  }, async () => {
    const rows = await Promise.all(
      FONT_MENU.map((font) =>
        exportProblems(vietnamesePangram(font), `${FONT_FACES[font].label} (${font})`),
      ),
    )
    expect(rows.flatMap((r) => r.problems)).toEqual([])
    expect(rows.length).toBe(FONT_MENU.length)
  })
})
