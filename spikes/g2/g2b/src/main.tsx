import { StrictMode, useEffect, useRef, useState } from "react"
import { createRoot } from "react-dom/client"
import { DndKitBoard } from "./board-dndkit.tsx"
import { PragmaticBoard } from "./board-pragmatic.tsx"
import { STAGES, type Stage } from "./data.ts"
import { createMeter, type MeterResult } from "./meter.ts"
import "./style.css"

const params = new URLSearchParams(location.search)
const lib = params.get("lib") === "dndkit" ? "dndkit" : "pragmatic"
const layout = params.get("layout") === "pills" ? "pills" : "six"
const collapsed: Stage[] = layout === "pills" ? ["not_now", "closed"] : []
const cards = Number(params.get("cards") ?? 500)
const seconds = Number(params.get("seconds") ?? 10)
if (params.get("hl") === "overlay") document.documentElement.classList.add("hl-overlay")
const meter = createMeter(lib, layout)
;(window as any).__g2 = { meter, lib, layout, stages: STAGES }

const link = (l: string, lay: string) => `?lib=${l}&layout=${lay}&cards=${cards}&seconds=${seconds}`

function Bar() {
  const [left, setLeft] = useState<number | null>(null)
  const [result, setResult] = useState<MeterResult | null>(null)
  const timer = useRef<number>(0)
  useEffect(() => () => clearInterval(timer.current), [])
  const start = () => {
    setResult(null)
    meter.start()
    const end = performance.now() + seconds * 1000
    setLeft(seconds)
    timer.current = window.setInterval(() => {
      const ms = end - performance.now()
      if (ms <= 0) {
        clearInterval(timer.current)
        setLeft(null)
        setResult(meter.stop())
      } else setLeft(Math.ceil(ms / 1000))
    }, 250)
  }
  const verdict =
    result && result.dragFrames > 0
      ? result.workMs.p95 < 16
        ? "frame work p95 under 16 ms"
        : "frame work p95 at or over 16 ms"
      : result
        ? "no drag frames recorded: start, then drag cards until the timer ends"
        : ""
  return (
    <div className="bar">
      <b>G2b</b>
      <nav>
        <a className={lib === "pragmatic" ? "on" : ""} href={link("pragmatic", layout)}>Pragmatic 4.0.0</a>
        <a className={lib === "dndkit" ? "on" : ""} href={link("dndkit", layout)}>@dnd-kit/react 0.5.3</a>
        <span>|</span>
        <a className={layout === "six" ? "on" : ""} href={link(lib, "six")}>Six columns</a>
        <a className={layout === "pills" ? "on" : ""} href={link(lib, "pills")}>Two pills</a>
      </nav>
      <button type="button" id="meter-start" disabled={left !== null} onClick={start}>
        {left !== null ? `Drag cards now… ${left}s` : `Start ${seconds} s measurement`}
      </button>
      {!result && left === null && (
        <span className="hint">Click Start, then keep dragging cards across columns{layout === "pills" ? " and onto the pills" : ""} until the timer ends.</span>
      )}
      {result && (
        <div className="result" id="meter-result">
          <span>
            {verdict}. Work p95 {result.workMs.p95} ms, interval p95 {result.intervalMs.p95} ms at ~{result.refreshHzEstimate} Hz,{" "}
            {result.dragFrames} drag frames, {result.longAnimationFrames} long frames.
          </span>
          <button type="button" onClick={() => navigator.clipboard.writeText(JSON.stringify(result, null, 2))}>
            Copy JSON
          </button>
        </div>
      )}
    </div>
  )
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Bar />
    {lib === "dndkit" ? <DndKitBoard cards={cards} collapsed={collapsed} /> : <PragmaticBoard cards={cards} collapsed={collapsed} />}
  </StrictMode>,
)
