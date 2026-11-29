export const APP_PREFIXES = [
  "/login",
  "/welcome",
  "/coach",
  "/paper",
  "/apply",
  "/settings",
  "/dev",
] as const

export type AppPrefix = (typeof APP_PREFIXES)[number]

export const START_PAGES = ["coach", "paper", "apply"] as const
export type StartPage = (typeof START_PAGES)[number]
export const DEFAULT_START_PAGE: StartPage = "apply"

export function startPath(startPage: string | null | undefined): string {
  const page = START_PAGES.find((p) => p === startPage) ?? DEFAULT_START_PAGE
  return `/${page}`
}

const AUTH_PREFIXES: readonly AppPrefix[] = ["/login", "/welcome"]

/**
 * `?next=` after logging in. Only same-origin app paths pass, so logging in is never an
 * open redirect, and the log-in screens themselves are dropped to avoid a loop.
 */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return null
  let url: URL
  try {
    url = new URL(next, "http://opencv.invalid")
  } catch {
    return null
  }
  if (url.origin !== "http://opencv.invalid") return null
  const prefix = APP_PREFIXES.find((p) => url.pathname === p || url.pathname.startsWith(`${p}/`))
  if (!prefix || AUTH_PREFIXES.includes(prefix)) return null
  return url.pathname + url.search + url.hash
}
