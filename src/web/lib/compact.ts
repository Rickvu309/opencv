import { useSyncExternalStore } from "react"

/** Below Tailwind's `sm` (640 px): the phone layout, the same edge as the `max-sm:` variant. */
const COMPACT_QUERY = "(max-width: 639.98px)"

let media: MediaQueryList | null | undefined
const listeners = new Set<() => void>()
const notify = () => {
  for (const listener of listeners) listener()
}

function compactMedia(): MediaQueryList | null {
  media ??=
    typeof window !== "undefined" && window.matchMedia ? window.matchMedia(COMPACT_QUERY) : null
  return media
}

/** One `change` listener for the whole app, added with the first subscriber. */
function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) compactMedia()?.addEventListener("change", notify)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) compactMedia()?.removeEventListener("change", notify)
  }
}

/** Whether the window is phone width now. False where there is no window. */
export function isCompact(): boolean {
  return compactMedia()?.matches ?? false
}

/** Whether the window is phone width, kept current as it resizes or rotates. */
export function useCompact(): boolean {
  return useSyncExternalStore(subscribe, isCompact, () => false)
}
