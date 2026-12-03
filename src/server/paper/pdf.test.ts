import { execFileSync, spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, describe, expect, test } from "vitest"
import { G1C_CORPUS } from "./fixtures/g1c-corpus.ts"
import { CHROMIUM_ARGS, chromiumPool } from "./pdf.ts"
import { printDocument } from "./print.ts"
import { verdictOf } from "./verdict.ts"

const poppler = spawnSync("pdftotext", ["-v"]).status === 0
const run = (cmd: string, args: string[]) => execFileSync(cmd, args, { encoding: "utf8" })
const lower = (words: readonly string[]) => words.map((w) => w.toLocaleLowerCase("vi"))

test("the PDF worker launches Chromium with font hinting off", () => {
  expect(CHROMIUM_ARGS).toContain("--font-render-hinting=none")
})

// CI installs Chromium and poppler for this file. A laptop without poppler skips it.
describe.skipIf(!poppler && !process.env.CI)("PDF export of the G1c corpus", () => {
  const chromium = chromiumPool({ size: 2 })
  const dir = mkdtempSync(join(tmpdir(), "oc12-pdf-"))
  afterAll(async () => {
    await chromium.close()
    rmSync(dir, { recursive: true, force: true })
  })

  test("page count equals the fit verdict, and every reader-facing check holds", {
    timeout: 300_000,
  }, async () => {
    const rows = await Promise.all(
      G1C_CORPUS.map(async (cv) => {
        const html = printDocument("cv", cv.doc, cv.id)
        const verdict = verdictOf(await chromium.measure(html), 1)
        const { bytes } = await chromium.pdf(html)
        const file = join(dir, `${cv.id}.pdf`)
        writeFileSync(file, bytes)
        const text = run("pdftotext", ["-enc", "UTF-8", file, "-"])
        const pages = Number(/^Pages:\s+(\d+)/m.exec(run("pdfinfo", [file]))?.[1])
        const fonts = run("pdffonts", [file]).trim().split("\n").slice(2)
        const raw = Buffer.from(bytes).toString("latin1")
        return {
          id: cv.id,
          pages,
          pagesMatch: pages === verdict.pages,
          fitsOnOne: verdict.fits === (pages === 1),
          nfc: text === text.normalize("NFC"),
          readingOrder:
            lower(text.normalize("NFC").split(/\s+/).filter(Boolean)).join(" ") ===
            lower(cv.words).join(" "),
          fontsEmbedded:
            fonts.length > 0 &&
            fonts.every((row) => / yes yes yes /.test(row) && !row.includes("Type 3")),
          links: cv.links.every((href) => raw.includes(`/URI (${href})`)),
        }
      }),
    )
    const failed = rows.filter((r) => Object.values(r).includes(false))
    expect(failed).toEqual([])
    expect(new Set(rows.map((r) => r.id)).size).toBe(30)
    expect(rows.filter((r) => r.pages === 1).length).toBeGreaterThan(5)
    expect(rows.filter((r) => r.pages > 1).length).toBeGreaterThan(5)
  })
})
