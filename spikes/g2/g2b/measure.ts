import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { loadavg } from "node:os"
import { extname, join, resolve } from "node:path"
import { chromium, type Page } from "playwright"

const root = resolve(import.meta.dirname, "dist")
const out = resolve(import.meta.dirname, "..", "out", "g2b")
mkdirSync(join(out, "traces"), { recursive: true })
if (!existsSync(join(root, "index.html"))) throw new Error("run `npm run g2b:build` first")

const args = process.argv.slice(2)
const rounds = Number(args[args.indexOf("--rounds") + 1] || 2)
const throttles = (args.includes("--throttles") ? args[args.indexOf("--throttles") + 1] : "1,4").split(",").map(Number)
const dragMs = Number(args.includes("--drag-ms") ? args[args.indexOf("--drag-ms") + 1] : 4000)

const extra = args.includes("--query") ? "&" + args[args.indexOf("--query") + 1] : ""
const onlyLib = args.includes("--lib") ? args[args.indexOf("--lib") + 1] : ""
const tag = args.includes("--tag") ? args[args.indexOf("--tag") + 1] : ""
const settleMs = Number(args.includes("--settle-ms") ? args[args.indexOf("--settle-ms") + 1] : 700)
const types: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" }
const server = createServer((req, res) => {
  const path = join(root, new URL(req.url ?? "/", "http://x").pathname.replace(/\/$/, "/index.html"))
  if (!path.startsWith(root) || !existsSync(path) || !statSync(path).isFile()) return res.writeHead(404).end()
  res.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" })
  createReadStream(path).pipe(res)
})
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r))
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/`

type Box = { x: number; y: number; w: number; h: number }
const center = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 })

async function box(page: Page, sel: string): Promise<Box> {
  const b = await page.locator(sel).first().boundingBox()
  if (!b) throw new Error(`no box for ${sel}`)
  return { x: b.x, y: b.y, w: b.width, h: b.height }
}

async function drag(page: Page, from: string, toSel: string, waypoints: Box[]) {
  const card = await page.locator(from).first().getAttribute("data-card")
  const start = center(await box(page, from))
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  for (let i = 1; i <= 6; i++) await page.mouse.move(start.x + i * 2, start.y + i * 2)
  const t0 = Date.now()
  let k = 0
  while (Date.now() - t0 < dragMs) {
    const phase = ((Date.now() - t0) / 1200) % 1
    const seg = waypoints.length - 1
    const f = phase * seg
    const i = Math.min(seg - 1, Math.floor(f))
    const a = center(waypoints[i])
    const b = center(waypoints[i + 1])
    const u = f - i
    const wiggle = Math.sin(k++ / 5) * 40
    await page.mouse.move(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u + wiggle)
    await page.waitForTimeout(4)
  }
  const end = center(await box(page, toSel))
  await page.mouse.move(end.x, end.y, { steps: 4 })
  await page.waitForTimeout(60)
  await page.mouse.up()
  await page.waitForTimeout(settleMs)
  return card!
}

function traceWork(path: string) {
  const events: any[] = JSON.parse(readFileSync(path, "utf8")).traceEvents
  const marks = events.filter((e) => e.name === "g2-start" || e.name === "g2-stop")
  const startMark = marks.find((e) => e.name === "g2-start")
  const stopMark = marks.find((e) => e.name === "g2-stop")
  if (!startMark || !stopMark) return null
  const pid = startMark.pid
  const threads = new Map<number, string>()
  for (const e of events) if (e.ph === "M" && e.name === "thread_name" && e.pid === pid) threads.set(e.tid, e.args.name)
  const mainTid = [...threads].find(([, n]) => n === "CrRendererMain")?.[0]
  const t0 = startMark.ts
  const t1 = stopMark.ts
  const slot = 1e6 / 60
  const busy = new Array(Math.ceil((t1 - t0) / slot)).fill(0)
  for (const e of events) {
    if (e.pid !== pid || e.tid !== mainTid || e.ph !== "X" || e.name !== "RunTask" || !e.dur) continue
    const a = Math.max(e.ts, t0)
    const b = Math.min(e.ts + e.dur, t1)
    for (let s = Math.floor((a - t0) / slot); s * slot + t0 < b && s < busy.length; s++) {
      const lo = Math.max(a, t0 + s * slot)
      const hi = Math.min(b, t0 + (s + 1) * slot)
      if (hi > lo) busy[s] += (hi - lo) / 1000
    }
  }
  const sorted = [...busy].sort((x, y) => x - y)
  const q = (p: number) => +sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)].toFixed(2)
  return { slots: busy.length, busyPerSlotMs: { p50: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1) }, slotsOver16ms: busy.filter((x) => x > 16).length }
}

const browser = await chromium.launch({ channel: "chromium", args: ["--disable-renderer-backgrounding", "--disable-background-timer-throttling"] })
const chromiumVersion = browser.version()
const results: any[] = []
const libs = (onlyLib ? [onlyLib] : ["pragmatic", "dndkit"]) as readonly ("pragmatic" | "dndkit")[]
const layouts = ["six", "pills"] as const

for (let round = 0; round < rounds; round++) {
  for (const throttle of throttles) {
    for (const layout of layouts) {
      for (const lib of round % 2 === 0 ? libs : [...libs].reverse()) {
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
        const page = await context.newPage()
        await page.goto(`${base}?lib=${lib}&layout=${layout}&cards=500${extra}`)
        await page.waitForFunction(() => document.querySelectorAll("[data-card]").length > 0)
        const rendered = await page.locator("[data-card]").count()
        const cdp = await context.newCDPSession(page)
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle })
        await page.waitForTimeout(300)
        const load = loadavg().map((x) => +x.toFixed(2))
        const tracePath = join(out, "traces", `${tag}r${round}-${lib}-${layout}-x${throttle}.json`)
        await browser.startTracing(page, { path: tracePath, categories: ["devtools.timeline", "disabled-by-default-devtools.timeline", "blink.user_timing", "toplevel"] })
        await page.evaluate(() => (window as any).__g2.meter.start())

        const cols = await page.locator("section.col").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.stage!))
        const waypoints: Box[] = []
        for (const s of cols) waypoints.push(await box(page, `section.col[data-stage=${s}] header`))
        const pills = layout === "pills" ? ["closed", "not_now"] : []
        for (const s of pills) waypoints.push(await box(page, `[data-pill=${s}]`))

        const drops: { card: string; to: string; landed: string; ok: boolean; target: string }[] = []
        const plan =
          layout === "pills"
            ? [
                { from: "section.col[data-stage=maybe] [data-card]", to: "closed", sel: "[data-pill=closed]", target: "pill" },
                { from: "section.col[data-stage=applied] [data-card]", to: "not_now", sel: "[data-pill=not_now]", target: "pill" },
              ]
            : [
                { from: "section.col[data-stage=maybe] [data-card]", to: "offer", sel: "section.col[data-stage=offer] .list", target: "column" },
                { from: "section.col[data-stage=applied] [data-card]", to: "not_now", sel: "section.col[data-stage=not_now] .list", target: "column" },
              ]
        for (const step of plan) {
          const card = await drag(page, step.from, step.sel, waypoints)
          const landed = await page.evaluate((id) => (window as any).__g2stages[id], card)
          drops.push({ card, to: step.to, landed, ok: landed === step.to, target: step.target })
        }
        const meter = await page.evaluate(() => (window as any).__g2.meter.stop())
        await browser.stopTracing()
        const trace = traceWork(tracePath)
        const row = { round, lib, layout, throttle, rendered, loadavg: load, meter, trace, drops }
        results.push(row)
        console.log(
          `G2B r${round} ${lib.padEnd(9)} ${layout.padEnd(5)} x${throttle} load=${load[0]} ` +
            `work p95=${meter.workMs.p95} interval p95=${meter.intervalMs.p95} frames=${meter.dragFrames} over16work=${meter.framesOver16msWork} loaf=${meter.longAnimationFrames}/${meter.longestAnimationFrameMs}ms ` +
            `trace busy p95=${trace?.busyPerSlotMs.p95} slots>16=${trace?.slotsOver16ms}/${trace?.slots} drops=${drops.map((d) => (d.ok ? "ok" : `FAIL(${d.card}->${d.landed})`)).join(",")}`,
        )
        await context.close()
      }
    }
  }
}
await browser.close()
server.close()
writeFileSync(join(out, `results${tag}.json`), JSON.stringify({ chromium: chromiumVersion, dragMs, results }, null, 2) + "\n")

const lines: string[] = [`chromium ${chromiumVersion}, ${rounds} rounds, drag ${dragMs} ms per drag, 2 drags per run, 1440x900 @2x`]
lines.push("lib        layout throttle | work p95 (each round) | trace busy p95 (each round) | slots>16ms | interval p95 | long frames (max ms) | drops")
for (const throttle of throttles)
  for (const layout of layouts)
    for (const lib of libs) {
      const rows = results.filter((r) => r.lib === lib && r.layout === layout && r.throttle === throttle)
      const work = rows.map((r) => r.meter.workMs.p95).join(" / ")
      const busy = rows.map((r) => r.trace?.busyPerSlotMs.p95 ?? "n/a").join(" / ")
      const over = rows.map((r) => `${r.trace?.slotsOver16ms}/${r.trace?.slots}`).join(" ")
      const iv = rows.map((r) => r.meter.intervalMs.p95).join(" / ")
      const lf = rows.map((r) => `${r.meter.longAnimationFrames}(${r.meter.longestAnimationFrameMs})`).join(" ")
      const drops = rows.flatMap((r) => r.drops).filter((d: any) => d.ok).length + "/" + rows.flatMap((r) => r.drops).length
      lines.push(`${lib.padEnd(10)} ${layout.padEnd(6)} x${throttle}       | ${work} | ${busy} | ${over} | ${iv} | ${lf} | ${drops}`)
    }
writeFileSync(join(out, `summary${tag}.txt`), lines.join("\n") + "\n")
console.log(lines.join("\n"))
