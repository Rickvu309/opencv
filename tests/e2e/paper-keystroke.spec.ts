import { type Page, expect, test } from "@playwright/test"
import { caretIn, longCv, openNewCv, writeDoc } from "./paper-editor.ts"

/**
 * The G1e keystroke probe from `spike/g1`: keydown to the end of the next frame's main-thread
 * work, at 4x CPU throttle, 200 keystrokes each, alternating the editor on a CV that runs two
 * pages over and a bare contenteditable. The bare floor is recorded first. Run with
 * E2E_PERF=1; CI runners are too noisy to gate on it.
 */
test.skip(!process.env.E2E_PERF, "set E2E_PERF=1 to run the keystroke probe")
test.setTimeout(300_000)
// Trace snapshots run in the page and would charge the editor's large DOM for every key.
test.use({ trace: "off" })

const KEYS = 200
const ROUND = 20
const GAP_MS = 90
const LETTERS = "abcdefghijklmnopqrstuvwxyz"

async function installProbe(page: Page) {
  await page.evaluate(() => {
    const samples: number[] = []
    let pending: number[] = []
    const channel = new MessageChannel()
    channel.port1.onmessage = () => {
      const end = performance.now()
      for (const t0 of pending) samples.push(end - t0)
      pending = []
    }
    document.addEventListener(
      "keydown",
      (e) => {
        if (e.repeat || e.key.length !== 1) return
        pending.push(e.timeStamp)
        if (pending.length === 1) requestAnimationFrame(() => channel.port2.postMessage(0))
      },
      true,
    )
    Object.assign(window, { __probe: samples })
  })
}

async function throttle(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 })
}

async function round(page: Page, focus: () => Promise<void>, start: number) {
  await page.bringToFront()
  await focus()
  for (let i = 0; i < ROUND; i++) {
    await page.keyboard.press((start + i) % 9 === 8 ? "Space" : LETTERS[(start + i * 7) % 26]!)
    await page.waitForTimeout(GAP_MS)
  }
}

const p95 = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.ceil(0.95 * sorted.length) - 1]!
}

test("a keystroke in the editor costs within 2 ms of a bare contenteditable", async ({
  page,
  baseURL,
  browser,
}) => {
  const id = await openNewCv(page, baseURL!)
  await writeDoc(page.request, baseURL!, id, (doc) => longCv(doc, 90))
  await page.reload()
  await page.locator(".paper-editable").waitFor()
  await expect(page.locator(".paper-fit-label")).toHaveText(/lines over/)
  const editorFocus = () => caretIn(page, ".p-item .p-para", "end")

  const bareContext = await browser.newContext()
  const bare = await bareContext.newPage()
  const text = "Ran 12 social campaigns and grew followers by 38% in four months. ".repeat(60)
  await bare.setContent(
    `<div contenteditable lang="vi" spellcheck="true" style="width:618px;font:15px/1.5 sans-serif">${text}</div>`,
  )
  const bareFocus = async () => {
    await bare.locator("[contenteditable]").click({ position: { x: 5, y: 5 } })
    await bare.keyboard.press("End")
  }

  for (const target of [bare, page]) {
    await throttle(target)
    await installProbe(target)
  }
  for (let r = 0; r < KEYS / ROUND; r++) {
    await round(bare, bareFocus, r * ROUND)
    await round(page, editorFocus, r * ROUND)
  }
  const read = (p: Page) => p.evaluate(() => (window as unknown as { __probe: number[] }).__probe)
  const bareSamples = await read(bare)
  const editorSamples = await read(page)
  const result = {
    bare: { n: bareSamples.length, p95: p95(bareSamples) },
    editor: { n: editorSamples.length, p95: p95(editorSamples) },
  }
  console.log(JSON.stringify(result))
  await test
    .info()
    .attach("keystroke.json", { body: JSON.stringify({ ...result, bareSamples, editorSamples }) })
  await bareContext.close()

  expect(result.editor.n).toBeGreaterThanOrEqual(KEYS * 0.9)
  expect(result.editor.p95).toBeLessThan(16)
  expect(result.editor.p95 - result.bare.p95).toBeLessThanOrEqual(2)
})
