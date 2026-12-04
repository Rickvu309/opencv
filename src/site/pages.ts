import type { AppPrefix } from "../domain/routes.ts"
import { ABOUT_DESCRIPTION, ABOUT_TITLE } from "./kept/about/about-copy.ts"
import { BLOG_DESCRIPTION, BLOG_POSTS } from "./kept/blog/blog-copy.ts"
import { HELP_DESCRIPTION, HELP_TITLE } from "./kept/help/help-copy.ts"
import { LANDING_DESCRIPTION, LANDING_TITLE } from "./kept/landing-copy.ts"
import { PRIVACY } from "./kept/legal/privacy-copy.ts"
import { TERMS } from "./kept/legal/terms-copy.ts"
import { PRICING_TITLE, pricingDescription } from "./kept/pricing-content.ts"

export const SITE_ORIGIN = "https://opencv.me"
export const SITE_NAME = "opencv"

export type PageKind =
  | "landing"
  | "pricing"
  | "about"
  | "help"
  | "blog"
  | "post"
  | "terms"
  | "privacy"
  | "not-found"

/** A path that starts with an app prefix belongs to the app, so it can never be a site page. */
type SitePath<P extends string> = P extends AppPrefix | `${AppPrefix}/${string}` ? never : P

export type PublicPage = {
  path: string
  kind: PageKind
  title: string
  description: string
  /** Set on blog posts, for the Article JSON-LD and the page's own lookup. */
  post?: { slug: string; date: string }
}

function page<P extends string>(
  path: SitePath<P>,
  kind: PageKind,
  title: string,
  description: string,
  post?: PublicPage["post"],
): PublicPage {
  return { path, kind, title, description, post }
}

export const PUBLIC_PAGES: readonly PublicPage[] = [
  page("/", "landing", LANDING_TITLE, LANDING_DESCRIPTION),
  page("/pricing", "pricing", PRICING_TITLE, pricingDescription()),
  page("/about", "about", ABOUT_TITLE, ABOUT_DESCRIPTION),
  page("/help", "help", HELP_TITLE, HELP_DESCRIPTION),
  page("/blog", "blog", "opencv. Blog", BLOG_DESCRIPTION),
  ...BLOG_POSTS.map((post) =>
    page(`/blog/${post.slug}`, "post", `opencv. ${post.title}`, post.dek, {
      slug: post.slug,
      date: post.date,
    }),
  ),
  page("/terms", "terms", `opencv. ${TERMS.title}`, TERMS.description),
  page("/privacy", "privacy", `opencv. ${PRIVACY.title}`, PRIVACY.description),
]

export const NOT_FOUND_PAGE: PublicPage = {
  path: "/404",
  kind: "not-found",
  title: "opencv. Page not found",
  description: "This page does not exist.",
}

/** Where the prerendered HTML for a page is written, relative to the site's dist folder. */
export function htmlFile(path: string): string {
  if (path === "/") return "index.html"
  return `${path.slice(1)}.html`
}
