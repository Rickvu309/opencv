import { useSyncExternalStore } from "react"

const KEY = "opencv.sidebar.hidden"
const listeners = new Set<() => void>()

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === "1"
  } catch {
    return false
  }
}

let hidden = typeof localStorage === "undefined" ? false : read()

/** Whether the desktop sidebar is folded away, kept in this browser across reloads. */
export const sidebar = {
  toggle: (next = !hidden) => {
    hidden = next
    try {
      localStorage.setItem(KEY, hidden ? "1" : "0")
    } catch {}
    for (const fn of listeners) fn()
  },
  subscribe: (fn: () => void) => {
    listeners.add(fn)
    return () => {
      listeners.delete(fn)
    }
  },
  read: () => hidden,
}

export function useSidebarHidden(): boolean {
  return useSyncExternalStore(sidebar.subscribe, sidebar.read, () => false)
}
