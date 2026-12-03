import { type Page, expect, test } from "@playwright/test"
import { caretIn, longCv, openNewCv, storedText, writeDoc } from "./paper-editor.ts"

/**
 * The G1e keystroke probe from `spike/g1`: keydown to the end of the next frame's main-thread
 * work, at 4x CPU throttle, in the editor on a CV that runs two pages over and in a bare
 * contenteditable holding the same text at the same width and font, in the same viewport.
 * After one discarded warm-up chunk each, every round types 200 keystrokes per target in
 * chunks of 20, alternating, and the rounds rotate which target goes first. The rule is judged
 * on the median round. Run with E2E_PERF=1; CI runners are too noisy to gate on it.
 */
test.skip(!process.env.E2E_PERF, "set E2E_PERF=1 to run the keystroke probe")
test.setTimeout(1_800_000)
// Trace snapshots run in the page and would charge the editor's large DOM for every key.
test.use({ trace: "off" })

const ROUNDS = Number(process.env.E2E_PERF_ROUNDS ?? 5)
const KEYS = 200
const CHUNK = 20
const GAP_MS = 90
const SETTLE_MS = 150
const LETTERS = "abcdefghijklmnopqrstuvwxyz"
const VIEWPORT = { width: 1280, height: 720 }

function installProbe() {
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
}

/** Sets 4x CPU throttle and returns the measured slowdown of a busy loop. */
async function throttle(page: Page): Promise<number> {
  const loop = async () => {
    const { ms } = await page.evaluate(() => {
      const t = performance.now()
      let x = 0
      for (let i = 0; i < 3e7; i++) x += i % 7
      return { ms: performance.now() - t, x }
    })
    return ms
  }
  const free = await loop()
  const cdp = await page.context().newCDPSession(page)
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 })
  return Math.round(((await loop()) / free) * 100) / 100
}

const pct = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)]!
}
const median = (values: number[]) => pct(values, 0.5)

test("a keystroke in the editor costs within 2 ms of a bare contenteditable", async ({
  page,
  baseURL,
  browser,
}) => {
  await page.setViewportSize(VIEWPORT)
  const id = await openNewCv(page, baseURL!)
  await writeDoc(page.request, baseURL!, id, (doc) => longCv(doc, 90))
  await page.reload()
  await page.locator(".paper-editable").waitFor()
  await expect(page.locator(".paper-fit-label")).toHaveText(/lines over/)

  // The bare page holds the editor's text, one paragraph per block, set like the bullet text.
  const lines = (await storedText(page.request, id)).split("\n")
  const look = await page
    .locator(".p-item .p-para")
    .first()
    .evaluate((el) => {
      const css = getComputedStyle(el)
      const family = css.fontFamily.split(",")[0]!.replace(/["']/g, "").trim()
      const faces: string[] = []
      for (const sheet of document.styleSheets) {
        for (const rule of sheet.cssRules) {
          if (rule instanceof CSSFontFaceRule) {
            const face = rule.style.getPropertyValue("font-family").replace(/["']/g, "").trim()
            if (face === family) faces.push(rule.cssText)
          }
        }
      }
      return {
        width: el.getBoundingClientRect().width,
        font: `${css.fontWeight} ${css.fontSize}/${css.lineHeight} ${css.fontFamily}`,
        faces: faces.join("\n"),
      }
    })
  const bareContext = await browser.newContext({ viewport: VIEWPORT })
  const bare = await bareContext.newPage()
  // A same-origin page that runs no script, so the editor's font files load here too.
  await bare.goto(`${baseURL}/health`)
  await bare.evaluate(
    async ({ lines, look }) => {
      const style = document.createElement("style")
      style.textContent = look.faces
      document.head.append(style)
      const root = document.createElement("div")
      root.contentEditable = "true"
      root.lang = "vi"
      root.spellcheck = true
      root.style.cssText = `width:${look.width}px;margin:48px auto;font:${look.font}`
      for (const line of lines) {
        const p = document.createElement("p")
        p.textContent = line
        p.style.margin = "0 0 4px"
        root.append(p)
      }
      document.body.replaceChildren(root)
      await document.fonts.load(look.font, lines.join(""))
    },
    { lines, look },
  )
  const firstBullet = lines.findIndex((l) => l.startsWith("Ran 1 "))

  const targets = [
    {
      name: "bare",
      page: bare,
      focus: async () => {
        await bare.evaluate((index) => {
          const p = document.querySelectorAll("[contenteditable] p")[index]!
          ;(p.parentElement as HTMLElement).focus()
          const text = p.firstChild as Text
          window.getSelection()!.collapse(text, text.length)
        }, firstBullet)
      },
    },
    { name: "editor", page, focus: () => caretIn(page, ".p-item .p-para", "end") },
  ] as const
  const throttleRatio: Record<string, number> = {}
  for (const t of targets) {
    throttleRatio[t.name] = await throttle(t.page)
    await t.page.evaluate(installProbe)
  }

  const chunk = async (t: (typeof targets)[number], start: number) => {
    await t.page.bringToFront()
    await t.focus()
    for (let i = 0; i < CHUNK; i++) {
      await t.page.keyboard.press((start + i) % 9 === 8 ? "Space" : LETTERS[(start + i * 7) % 26]!)
      await t.page.waitForTimeout(GAP_MS)
    }
    await t.page.waitForTimeout(SETTLE_MS)
  }
  const take = (t: (typeof targets)[number]) =>
    t.page.evaluate(() => {
      const probe = (window as unknown as { __probe: number[] }).__probe
      return probe.splice(0, probe.length)
    })

  for (const t of targets) await chunk(t, 0)
  for (const t of targets) await take(t)

  const rounds = []
  for (let r = 0; r < ROUNDS; r++) {
    const order = r % 2 === 0 ? [...targets] : [...targets].reverse()
    for (let c = 0; c < KEYS / CHUNK; c++) for (const t of order) await chunk(t, c * CHUNK)
    const [bareSamples, editorSamples] = await Promise.all(targets.map(take))
    const row = {
      round: r + 1,
      first: order[0]!.name,
      bare: { n: bareSamples!.length, p50: pct(bareSamples!, 0.5), p95: pct(bareSamples!, 0.95) },
      editor: {
        n: editorSamples!.length,
        p50: pct(editorSamples!, 0.5),
        p95: pct(editorSamples!, 0.95),
      },
    }
    console.log(JSON.stringify(row))
    rounds.push(row)
  }
  const gaps = rounds.map((r) => r.editor.p95 - r.bare.p95)
  const result = {
    throttleRatio,
    rounds,
    bareP95: median(rounds.map((r) => r.bare.p95)),
    editorP95: median(rounds.map((r) => r.editor.p95)),
    gapP95: { median: median(gaps), min: Math.min(...gaps), max: Math.max(...gaps) },
  }
  console.log(JSON.stringify(result))
  await test.info().attach("keystroke.json", { body: JSON.stringify(result) })
  await bareContext.close()

  for (const r of rounds) expect(r.editor.n).toBeGreaterThanOrEqual(KEYS * 0.9)
  expect.soft(result.editorP95).toBeLessThan(16)
  expect(result.gapP95.median).toBeLessThanOrEqual(2)
})
