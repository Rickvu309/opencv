import { writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { chromium } from 'playwright'
import { serveDist } from './serve.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const OUT = join(here, '..', 'out')
mkdirSync(OUT, { recursive: true })

const KEYS = 200
const ROUND = 20
const GAP_MS = 90
const REPEATS = Number(process.env.G1E_REPEATS ?? 3)
const LETTERS = 'abcdefghijklmnopqrstuvwxyz'

const pct = (a, p) => {
  const s = [...a].sort((x, y) => x - y)
  return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]
}
const stat = (a) => ({
  n: a.length,
  p50: +pct(a, 0.5).toFixed(2),
  p95: +pct(a, 0.95).toFixed(2),
  max: +Math.max(...a).toFixed(2),
  mean: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2),
})

async function open(browser, url, rate) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1100 } })
  const page = await ctx.newPage()
  await page.goto(url)
  await page.waitForSelector('html[data-ready="1"]')
  const cdp = await ctx.newCDPSession(page)
  const loop = () =>
    page.evaluate(() => {
      const t = performance.now()
      let x = 0
      for (let i = 0; i < 3e7; i++) x += i % 7
      return performance.now() - t
    })
  const loop1 = await loop()
  await cdp.send('Emulation.setCPUThrottlingRate', { rate })
  const loopN = await loop()
  await page.evaluate(() => window.__spike.adapter.focusBlock('scr-a'))
  return { ctx, page, throttleRatio: +(loopN / loop1).toFixed(2) }
}

async function typeRound(page, startIndex) {
  await page.bringToFront()
  await page.evaluate(() => window.__spike.adapter.focusBlock('scr-a'))
  for (let i = 0; i < ROUND; i++) {
    const k = (startIndex + i) % 9 === 8 ? 'Space' : LETTERS[(startIndex + i * 7) % 26]
    await page.keyboard.press(k)
    await page.waitForTimeout(GAP_MS)
  }
  await page.waitForTimeout(150)
}

async function measure(browser, base, label, { rate, query }) {
  const editor = await open(browser, `${base}?mode=editor&zoom=100${query}`, rate)
  const bare = await open(browser, `${base}?mode=bare&zoom=100${query}`, rate)
  for (const t of [editor, bare]) {
    await typeRound(t.page, 0)
    await typeRound(t.page, 0)
    await t.page.evaluate(() => window.__spike.probe.reset())
  }
  for (let r = 0; r < KEYS / ROUND; r++) {
    await typeRound(editor.page, r * ROUND)
    await typeRound(bare.page, r * ROUND)
  }
  const grab = (t) => t.page.evaluate(() => ({ samples: window.__spike.probe.samples.slice(), sources: window.__spike.probe.sources }))
  const e = await grab(editor)
  const b = await grab(bare)
  const out = {
    label,
    rate,
    query,
    editor: { ...stat(e.samples), sources: e.sources },
    bare: { ...stat(b.samples), sources: b.sources },
    throttleBusyLoopRatio: { editorPage: editor.throttleRatio, barePage: bare.throttleRatio },
    deltaP50: +(stat(e.samples).p50 - stat(b.samples).p50).toFixed(2),
    deltaP95: +(stat(e.samples).p95 - stat(b.samples).p95).toFixed(2),
    editorSamples: e.samples.map((v) => +v.toFixed(2)),
    bareSamples: b.samples.map((v) => +v.toFixed(2)),
  }
  await editor.ctx.close()
  await bare.ctx.close()
  return out
}

const { server, url } = await serveDist()
const CHANNELS = (process.env.G1E_CHANNELS ?? 'chromium,headless-shell,chromium-headed').split(',')
const launch = (c) =>
  c === 'headless-shell' ? chromium.launch() : c === 'chromium-headed' ? chromium.launch({ channel: 'chromium', headless: false }) : chromium.launch({ channel: c })
let browser = await launch(CHANNELS[0])
const results = {
  label: 'G1e keydown to next frame, Playwright Chromium, CDP Emulation.setCPUThrottlingRate',
  chromiumVersion: browser.version(),
  engines: { 'chromium-headed': 'Playwright channel chromium with a visible window (real display compositor and vsync)', chromium: 'Playwright channel chromium (new headless, full Chromium code path)', 'headless-shell': 'Playwright chromium-headless-shell (old headless)' },
  host: { platform: process.platform, arch: process.arch, node: process.version },
  keystrokesPerTarget: KEYS,
  alternation: `${ROUND} keystrokes per target per round, editor then bare`,
  gapMs: GAP_MS,
  runs: [],
}
const plan = []
for (let i = 0; i < REPEATS; i++) plan.push([CHANNELS[0], `primary-4x-fill2-run${i + 1}`, { rate: 4, query: '&tick=off&fill=2' }])
plan.push([CHANNELS[0], 'fill1-4x', { rate: 4, query: '&tick=off&fill=1' }])
plan.push([CHANNELS[0], 'fill2-4x-remote-steps-on', { rate: 4, query: '&tick=other&tickMs=3000&fill=2' }])
plan.push([CHANNELS[0], 'fill2-4x-library-plugin', { rate: 4, query: '&tick=off&fill=2&lib=1' }])
plan.push([CHANNELS[0], 'fill2-1x-reference', { rate: 1, query: '&tick=off&fill=2' }])
plan.push([CHANNELS[0], 'sensitivity-burn-8ms-in-keydown', { rate: 4, query: '&tick=off&fill=2&burn=8' }])
for (const c of CHANNELS.slice(1)) plan.push([c, 'fill2-4x', { rate: 4, query: '&tick=off&fill=2' }])
let current = CHANNELS[0]
for (const [channel, label, cfg] of plan) {
  if (channel !== current) {
    await browser.close()
    browser = await launch(channel)
    current = channel
  }
  const r = await measure(browser, url, label, cfg)
  r.engine = channel
  results.runs.push(r)
  console.log(channel, label, 'editor', JSON.stringify(r.editor), 'bare', JSON.stringify(r.bare), 'dP50', r.deltaP50, 'dP95', r.deltaP95, 'throttle', JSON.stringify(r.throttleBusyLoopRatio))
}
await browser.close()
server.close()
writeFileSync(join(OUT, 'g1e-results.json'), JSON.stringify(results, null, 2))
