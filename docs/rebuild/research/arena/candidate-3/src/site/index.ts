import type { Settings, StartPage } from "../account"
import type { SeoPlan } from "./seo"
import type { AppPath } from "./shared"

export * from "./shared"
export type { PageSpec, Violation } from "./content"

/**
 * What `/` does. Pure: the Hono adapter does the cookie lookup (AccountModule.visitor) and hands
 * in the settings or null.
 *   signed-in  -> 302 to the person's start page (preference, default /apply). Never cached.
 *   signed-out -> the prerendered landing, 200. Also never shared-cached, because the SAME URL
 *                 answers differently by cookie; every other landing path is public and cacheable.
 */
export type EntryDecision =
  | { readonly kind: "redirect"; readonly to: AppPath; readonly status: 302 }
  | { readonly kind: "landing" }

export function startPagePath(p: StartPage): AppPath {
  throw new Error("not implemented") // coach -> /coach, paper -> /paper, apply -> /apply
}

export type PageHit =
  | { readonly kind: "html"; readonly status: 200 | 404; readonly body: string; readonly cache: "public" | "private" }
  | { readonly kind: "miss" }

export interface LegacyRedirect {
  readonly to: string
  readonly status: 301
}

/** PUBLIC ENTRY of the Site context. Owns: the prerendered build, the manifest, SEO artifacts, the redirect table. No database. */
export interface SiteModule {
  entry(settings: Settings | null, query: URLSearchParams): EntryDecision
  /** Prerendered page by exact path, or the real 404 page. Never falls through to the SPA. */
  page(path: string): PageHit
  /** `/sign-in` -> `/login` (query kept), `/sign-up` -> `/login`. Everything else null. */
  legacy(pathAndSearch: string): LegacyRedirect | null
  /** `app.opencv.me/<x>` -> `https://opencv.me/<x>`. */
  canonicalHost(host: string, pathAndSearch: string): string | null
  readonly seo: SeoPlan
}

export function createSite(deps: { readonly manifest: SiteManifest; readonly origin: string }): SiteModule {
  throw new Error("not implemented")
}

/** Written by `pnpm build:site` after auditPages passes. Hono reads it once at boot. */
export interface SiteManifest {
  readonly pages: readonly { readonly path: string; readonly file: string; readonly status: 200 | 404; readonly lastmod: string }[]
  readonly builtFrom: string
}
