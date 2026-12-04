import { useEffect, useReducer, useRef } from "react"

/**
 * `shown` until the script runs, so the prerendered text is visible with no script.
 * An element below the fold becomes `waiting` (hidden) and then `entered` once it scrolls
 * into view, which plays its reveal. An element already on screen stays `shown`.
 */
export type RevealState = "shown" | "waiting" | "entered"

export function useReveal<T extends Element>(threshold = 0.15) {
  const ref = useRef<T>(null)
  const [state, setState] = useReducer((_: RevealState, next: RevealState) => next, "shown")

  useEffect(() => {
    const element = ref.current
    if (!element || typeof IntersectionObserver === "undefined") return
    let first = true
    const observer = new IntersectionObserver(
      ([entry]) => {
        const visible = entry?.isIntersecting ?? false
        if (first) {
          first = false
          if (visible) return observer.disconnect()
          return setState("waiting")
        }
        if (visible) {
          setState("entered")
          observer.disconnect()
        }
      },
      { threshold },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [threshold])

  return [ref, state] as const
}
