import { useEffect, useRef, useState } from "react"
import { type RunView, type StoredEvent, foldRun } from "../../../domain/coach/events.ts"

/**
 * Tails one unfinished run. The stream replays the run from its first event, so the fold is
 * whole; EventSource resumes with Last-Event-ID by itself and repeats are dropped by `seq`.
 * Folding waits for the next frame so a burst of text deltas renders once.
 */
export function useLiveRun(runId: string | null, onEnd: () => void): RunView | null {
  const [live, setLive] = useState<{ runId: string; view: RunView } | null>(null)
  const endRef = useRef(onEnd)
  useEffect(() => {
    endRef.current = onEnd
  })

  useEffect(() => {
    if (!runId) return
    const events = new Map<number, StoredEvent>()
    const source = new EventSource(`/api/coach/runs/${encodeURIComponent(runId)}/events`)
    let frame = 0
    const flush = () => {
      frame = 0
      const view = foldRun([...events.values()])
      setLive({ runId, view })
      if (view.end.kind !== "working") {
        source.close()
        endRef.current()
      }
    }
    source.addEventListener("run", (e) => {
      const stored = JSON.parse((e as MessageEvent<string>).data) as StoredEvent
      if (events.has(stored.seq)) return
      events.set(stored.seq, stored)
      if (stored.event.t === "done" || stored.event.t === "error") source.close()
      if (!frame) frame = requestAnimationFrame(flush)
    })
    return () => {
      if (frame) cancelAnimationFrame(frame)
      source.close()
    }
  }, [runId])

  return live?.runId === runId ? live.view : null
}
