/**
 * Browser-safe entry for the public site and for the app's link-building: the path tables and
 * the one `next=` parser. Landing CTAs and the SPA both call these; nobody writes "/login" twice.
 */

/** Pages the prerender writes. Generated from the manifest at build time; this is the type-level view. */
export const SITE_PATHS = ["/", "/pricing", "/about", "/help", "/stories", "/blog", "/terms", "/privacy"] as const
export type SitePath = (typeof SITE_PATHS)[number]
/** `/blog/<slug>` pages are data-driven; one prefix, not N paths. */
export const SITE_PREFIXES = ["/blog/"] as const

/** First path segments owned by the SPA. A visit to one of these never gets a landing page. */
export const APP_PREFIXES = ["/login", "/welcome", "/coach", "/paper", "/apply", "/settings"] as const
export type AppPrefix = (typeof APP_PREFIXES)[number]
/** Server-only prefixes: never indexed, never prerendered. */
export const SERVER_PREFIXES = ["/api", "/print", "/health", "/dev"] as const

type Head<P extends string> = P extends `/${infer H}/${string}` ? `/${H}` : P
/** Compile-time proof: no landing path starts with an app/server prefix. Becomes `never` on overlap. */
export type PathOverlap = Extract<Head<SitePath>, AppPrefix | (typeof SERVER_PREFIXES)[number]>
export const _noOverlap: [PathOverlap] extends [never] ? true : never = true

export const SIGN_IN_PATH = "/login" as const
/** Old landing CTAs pointed at this. Kept alive by a 301, never written by new code. */
export const LEGACY_SIGN_IN_PATH = "/sign-in" as const

export type AppPath = `${AppPrefix}${string}`

/**
 * Boundary parser for `?next=`. Same-origin app paths only, no scheme, no `//`, no backslash.
 * Returns null on anything else, so sign-in cannot be turned into an open redirect.
 */
export function parseNext(raw: string | null | undefined): AppPath | null {
  throw new Error("not implemented")
}

export function signInHref(next?: AppPath): string {
  throw new Error("not implemented") // TODO: next ? `/login?next=${encodeURIComponent(next)}` : "/login"
}
