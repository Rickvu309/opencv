import type { SitePath } from "./shared"

export interface PageMeta {
  readonly title: string
  readonly description: string
  readonly canonical: string
  readonly og: { readonly image: string; readonly type: "website" | "article" }
  readonly jsonLd: readonly JsonLd[]
  readonly robots: "index,follow" | "noindex,nofollow"
}
export type JsonLd =
  | { readonly "@type": "Organization" | "WebSite"; readonly name: string; readonly url: string }
  | { readonly "@type": "Article"; readonly headline: string; readonly datePublished: string; readonly author: string }
  | { readonly "@type": "FAQPage"; readonly mainEntity: readonly { readonly name: string; readonly acceptedAnswer: string }[] }

/** One input, four artifacts: <head> tags, sitemap.xml, robots.txt, and the response headers. */
export interface SeoPlan {
  head(path: string): PageMeta
  sitemap(): string
  robots(): string
  /** App shell and API: X-Robots-Tag noindex. Landing pages: none. 404: noindex. */
  headers(path: string): Readonly<Record<string, string>>
}

export function planSeo(input: { readonly origin: string; readonly pages: readonly { path: SitePath | `/blog/${string}`; lastmod: string; meta: Omit<PageMeta, "canonical"> }[] }): SeoPlan {
  throw new Error("not implemented")
  // TODO: canonical = origin + path (no query, no trailing slash); sitemap lists only indexable, status-200 pages;
  //       robots: Allow /, Disallow /api/ /print/ /dev/ and APP_PREFIXES, Sitemap: origin/sitemap.xml
}
