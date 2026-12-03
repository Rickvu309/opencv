export type MeterResult = {
  lib: string
  layout: string
  userAgent: string
  hardwareConcurrency: number
  durationMs: number
  dragFrames: number
  refreshHzEstimate: number
  intervalMs: { p50: number; p95: number; p99: number; max: number }
  workMs: { p50: number; p95: number; p99: number; max: number }
  framesOver16msInterval: number
  framesOver16msWork: number
  longAnimationFrames: number
  longestAnimationFrameMs: number
  dragEvents: number
}

const q = (xs: number[], p: number) => {
  if (xs.length === 0) return NaN
  const s = [...xs].sort((a, b) => a - b)
  return +s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)].toFixed(2)
}

export function createMeter(lib: string, layout: string) {
  let running = false
  let native = false
  let pointer = false
  let armed = false
  let last = 0
  let startedAt = 0
  let intervals: number[] = []
  let work: number[] = []
  let allIntervals: number[] = []
  let loafs: number[] = []
  let dragEvents = 0
  const channel = new MessageChannel()
  let frameStart = 0
  let frameWasActive = false
  let inputWork = 0
  let inputPending = false
  channel.port1.onmessage = () => {
    if (running && frameWasActive) work.push(performance.now() - frameStart + inputWork)
    inputWork = 0
  }
  const inputChannel = new MessageChannel()
  inputChannel.port1.onmessage = (e) => {
    inputWork += performance.now() - (e.data as number)
    inputPending = false
  }
  const mark = () => {
    if (inputPending) return
    inputPending = true
    inputChannel.port2.postMessage(performance.now())
  }
  for (const t of ["pointermove", "dragover", "dragenter", "dragleave"]) window.addEventListener(t, mark, { capture: true, passive: true })

  const on = (t: string, f: (e: Event) => void) => document.addEventListener(t, f, { capture: true, passive: true })
  const isActive = () => native || pointer
  on("dragstart", () => (native = true))
  on("dragend", () => (native = false))
  on("drop", () => (native = false))
  on("pointerdown", (e) => (armed = !!(e.target as Element).closest?.("[data-card]")))
  on("pointermove", () => {
    if (armed) pointer = true
    if (isActive()) dragEvents++
  })
  on("dragover", () => native && dragEvents++)
  on("pointerup", () => ((armed = false), (pointer = false)))
  on("pointercancel", () => ((armed = false), (pointer = false)))

  let observer: PerformanceObserver | null = null
  try {
    observer = new PerformanceObserver((list) => {
      if (!running) return
      for (const e of list.getEntries()) loafs.push(e.duration)
    })
    observer.observe({ type: "long-animation-frame", buffered: false })
  } catch {}

  const tick = (now: number) => {
    if (!running) return
    if (last) {
      allIntervals.push(now - last)
      if (isActive()) intervals.push(now - last)
    }
    last = now
    frameStart = now
    frameWasActive = isActive()
    channel.port2.postMessage(0)
    requestAnimationFrame(tick)
  }

  return {
    start() {
      intervals = []
      work = []
      allIntervals = []
      loafs = []
      dragEvents = 0
      last = 0
      running = true
      startedAt = performance.now()
      performance.mark("g2-start")
      requestAnimationFrame(tick)
    },
    get running() {
      return running
    },
    stop(): MeterResult {
      running = false
      performance.mark("g2-stop")
      const median = q(allIntervals, 0.5)
      return {
        lib,
        layout,
        userAgent: navigator.userAgent,
        hardwareConcurrency: navigator.hardwareConcurrency,
        durationMs: Math.round(performance.now() - startedAt),
        dragFrames: intervals.length,
        refreshHzEstimate: median ? Math.round(1000 / median) : NaN,
        intervalMs: { p50: q(intervals, 0.5), p95: q(intervals, 0.95), p99: q(intervals, 0.99), max: q(intervals, 1) },
        workMs: { p50: q(work, 0.5), p95: q(work, 0.95), p99: q(work, 0.99), max: q(work, 1) },
        framesOver16msInterval: intervals.filter((x) => x > 16.7).length,
        framesOver16msWork: work.filter((x) => x > 16).length,
        longAnimationFrames: loafs.length,
        longestAnimationFrameMs: loafs.length ? Math.round(Math.max(...loafs)) : 0,
        dragEvents,
      }
    },
  }
}
