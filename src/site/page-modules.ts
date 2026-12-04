import type { ComponentType } from "react"
import type { PageKind } from "./pages.ts"

export type PageComponent = ComponentType<{ slug?: string }>

/**
 * Each kind of page and how to load it. The prerender and the browser share this map, so
 * the browser hydrates the same component the HTML came from. `file` is the module's key in
 * the Vite manifest, which the prerender uses to preload the page's chunk.
 */
export const PAGE_MODULES: Record<PageKind, { file: string; load(): Promise<PageComponent> }> = {
  landing: {
    file: "kept/landing-page.tsx",
    load: () => import("./kept/landing-page.tsx").then((m) => m.LandingPage),
  },
  pricing: {
    file: "kept/landing-pricing.tsx",
    load: () => import("./kept/landing-pricing.tsx").then((m) => m.PricingPage),
  },
  about: {
    file: "kept/about/about-page.tsx",
    load: () => import("./kept/about/about-page.tsx").then((m) => m.AboutPage),
  },
  help: {
    file: "kept/help/help-page.tsx",
    load: () => import("./kept/help/help-page.tsx").then((m) => m.HelpPage),
  },
  blog: {
    file: "kept/blog/blog-index.tsx",
    load: () => import("./kept/blog/blog-index.tsx").then((m) => m.BlogIndexPage),
  },
  post: {
    file: "kept/blog/blog-post.tsx",
    load: () => import("./kept/blog/blog-post.tsx").then((m) => m.BlogPostPage),
  },
  terms: {
    file: "kept/legal/terms.tsx",
    load: () => import("./kept/legal/terms.tsx").then((m) => m.TermsPage),
  },
  privacy: {
    file: "kept/legal/privacy.tsx",
    load: () => import("./kept/legal/privacy.tsx").then((m) => m.PrivacyPage),
  },
  "not-found": {
    file: "kept/not-found.tsx",
    load: () => import("./kept/not-found.tsx").then((m) => m.NotFoundPage),
  },
}
