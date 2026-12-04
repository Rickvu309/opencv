/**
 * Runs `run` once the main thread is idle, and no later than `timeout` ms, so work that can
 * wait never lands in a keystroke's frame. Returns a cancel.
 */
export function whenIdle(run: () => void, timeout: number): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(run, { timeout })
    return () => cancelIdleCallback(id)
  }
  const id = setTimeout(run, Math.min(timeout, 50))
  return () => clearTimeout(id)
}
