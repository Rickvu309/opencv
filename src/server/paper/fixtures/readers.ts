import { execFileSync, spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { extractText, getDocumentProxy } from "unpdf"

/** The three readers of G1d: poppler, the browser's pdf.js, and pdfminer.six as the ATS-style parser. */
export const READERS = ["pdftotext", "pdf.js", "pdfminer"] as const
export type Reader = (typeof READERS)[number]

export const readersInstalled =
  spawnSync("pdftotext", ["-v"]).status === 0 && spawnSync("pdf2txt.py", ["--version"]).status === 0

const run = (cmd: string, args: string[]) => execFileSync(cmd, args, { encoding: "utf8" })

export async function readPdf(file: string) {
  const pdf = await getDocumentProxy(new Uint8Array(readFileSync(file)))
  const { text: pdfjs } = await extractText(pdf, { mergePages: true })
  const uris: string[] = []
  for (let n = 1; n <= pdf.numPages; n++) {
    for (const a of await (await pdf.getPage(n)).getAnnotations()) if (a.url) uris.push(a.url)
  }
  const texts: Record<Reader, string> = {
    pdftotext: run("pdftotext", ["-enc", "UTF-8", file, "-"]),
    "pdf.js": pdfjs,
    pdfminer: run("pdf2txt.py", [file]),
  }
  return { texts, uris }
}

const tokens = (text: string) =>
  text
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.toLocaleLowerCase("vi"))

/**
 * What one reader got wrong, or nothing. The text must already be NFC as read, not after we
 * normalize it, and its words must equal the document's in reading order, bullets included.
 */
export function misreadings(text: string, words: readonly string[]) {
  const got = tokens(text)
  const want = tokens(words.join(" "))
  const problems: string[] = []
  if (text !== text.normalize("NFC")) problems.push("not NFC")
  const at = want.findIndex((w, i) => got[i] !== w)
  if (at !== -1 || got.length !== want.length) {
    const i = at === -1 ? want.length : at
    problems.push(
      `read ${JSON.stringify(got.slice(i, i + 3))} for ${JSON.stringify(want.slice(i, i + 3))}`,
    )
  }
  const bullets = (ws: readonly string[]) => ws.filter((w) => w === "•").length
  if (bullets(got) !== bullets(want)) problems.push(`${bullets(got)} of ${bullets(want)} bullets`)
  return problems
}
