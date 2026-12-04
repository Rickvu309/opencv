export const APP_PREFIXES = [
  "/login",
  "/welcome",
  "/coach",
  "/paper",
  "/apply",
  "/settings",
  "/you",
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
 * Whitespace and control characters are refused because browsers strip them from URLs,
 * which can turn `/\t/host` into `//host`.
 */
function hasUnsafeChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code <= 0x20 || code === 0x7f || code === 0x5c) return true
  }
  return false
}

export function safeNext(next: string | null | undefined): string | null {
  if (!next?.startsWith("/") || next.startsWith("//") || hasUnsafeChar(next)) return null
  const pathname = next.split(/[?#]/, 1)[0] ?? ""
  if (pathname.split("/").some((segment) => segment === "." || segment === "..")) return null
  const prefix = APP_PREFIXES.find((p) => pathname === p || pathname.startsWith(`${p}/`))
  if (!prefix || AUTH_PREFIXES.includes(prefix)) return null
  return next
}
