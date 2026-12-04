import { describe, expect, it } from "vitest"
import { MAX_FILE_BYTES, parseInWorker, pdfPages } from "./attachments.ts"

/** A minimal valid PDF with a page tree of `count` pages and a correct xref table. */
function pdfWithPages(count: number): Uint8Array {
  const kids = Array.from({ length: count }, (_, i) => `${i + 3} 0 R`).join(" ")
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${kids}] /Count ${count} >>`,
    ...Array.from(
      { length: count },
      () => "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>",
    ),
  ]
  let body = "%PDF-1.4\n"
  const offsets = objects.map((object, i) => {
    const at = body.length
    body += `${i + 1} 0 obj\n${object}\nendobj\n`
    return at
  })
  const xref = body.length
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  body += offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("")
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return new TextEncoder().encode(body)
}

/** The verify report's crafted 400 KB file: `/Type /Pages ` repeated, no `>` and no `/Count`. */
const craftedPdf = () => new TextEncoder().encode(`%PDF-1.4\n${"/Type /Pages ".repeat(31_507)}`)

/** The longest the event loop went without running a 5 ms timer while `work` ran. */
async function longestStall(work: Promise<unknown>): Promise<number> {
  let last = performance.now()
  let longest = 0
  const timer = setInterval(() => {
    const now = performance.now()
    longest = Math.max(longest, now - last)
    last = now
  }, 5)
  await work
  clearInterval(timer)
  return Math.max(longest, performance.now() - last)
}

describe("pdfPages", () => {
  it("counts the pages of a real page tree", async () => {
    expect(await pdfPages(pdfWithPages(2))).toBe(2)
    expect(await pdfPages(pdfWithPages(7))).toBe(7)
  })

  it("reads the crafted 400 KB file as null without stalling the event loop", async () => {
    const crafted = craftedPdf()
    expect(crafted.byteLength).toBe(409_600)
    let pages: number | null | undefined
    const stall = await longestStall(
      pdfPages(crafted).then((n) => {
        pages = n
      }),
    )
    expect(pages).toBeNull()
    // The old regex count stalled 8.8 s here; under a busy test run timers still slip ~150 ms.
    expect(stall).toBeLessThan(1_000)
  })

  it("reads a file over the size limit, or a parse over the time limit, as null", async () => {
    expect(await pdfPages(new Uint8Array(MAX_FILE_BYTES + 1))).toBeNull()
    expect(await pdfPages(pdfWithPages(2), { timeoutMs: 0 })).toBeNull()
  })

  it("settles once when a worker fails after it answered or after the time limit", async () => {
    const worker = new URL("./fixtures/late-failure-worker.ts", import.meta.url)
    const bytes = new Uint8Array([1])
    const accept = (n: unknown) => (typeof n === "number" ? n : null)
    expect(await parseInWorker(worker, "throw", bytes, accept)).toBe(1)
    expect(await parseInWorker(worker, "oom", bytes, accept, 1)).toBeNull()
    expect(await parseInWorker(worker, "oom", bytes, () => null)).toBeNull()
    // A late error event with no listener would crash the process before this resolves.
    await new Promise((resolve) => setTimeout(resolve, 500))
  })
})
