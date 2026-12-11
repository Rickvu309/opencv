import { TAB_MEMORY } from "../lib/session.ts"

/** The phone tab bar's four areas, in bar order. */
export const APP_TABS = ["home", "cvs", "apply", "you"] as const
export type AppTab = (typeof APP_TABS)[number]

/** Where each tab opens the first time, and where tapping the tab you are on returns. */
export const TAB_ROOTS: Record<AppTab, string> = {
  home: "/home",
  cvs: "/cvs",
  apply: "/apply",
  you: "/you",
}

/** Each tab's URL prefixes. Settings opens from You, so it is You's. */
const TAB_PREFIXES: readonly (readonly [string, AppTab])[] = [
  ["/home", "home"],
  ["/chats", "home"],
  ["/cvs", "cvs"],
  ["/apply", "apply"],
  ["/you", "you"],
  ["/settings", "you"],
]

/** The tab a path belongs to, derived from the route and never stored. */
export function tabOf(pathname: string): AppTab | null {
  const hit = TAB_PREFIXES.find(([p]) => pathname === p || pathname.startsWith(`${p}/`))
  return hit ? hit[1] : null
}

/** The last path on each tab in this browser tab, so switching tabs keeps your place. */
export type TabMemory = Record<AppTab, string>

/** Reads `opencv.tabs`, keeping only paths that still belong to their tab. */
export function readTabMemory(): TabMemory {
  const memory = { ...TAB_ROOTS }
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(TAB_MEMORY) ?? "{}")
    if (typeof parsed !== "object" || parsed === null) return memory
    for (const tab of APP_TABS) {
      const href: unknown = (parsed as Record<string, unknown>)[tab]
      if (typeof href === "string" && tabOf(href.split(/[?#]/, 1)[0] ?? "") === tab)
        memory[tab] = href
    }
  } catch {}
  return memory
}

/** Records `href` as the last place on the tab its path belongs to. */
export function rememberTab(href: string) {
  const tab = tabOf(href.split(/[?#]/, 1)[0] ?? "")
  if (!tab) return
  try {
    sessionStorage.setItem(TAB_MEMORY, JSON.stringify({ ...readTabMemory(), [tab]: href }))
  } catch {}
}
