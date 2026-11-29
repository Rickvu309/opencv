/** SEO artifacts: generated from the same path list that serves the pages, so a page cannot ship without them. */
import { LANDING_PATHS, SITE_ORIGIN } from "./routes";

export interface PageMeta { readonly path: string; readonly title: string; readonly description: string; readonly ogImage: string; readonly kind: "website" | "article"; readonly updated?: string }

export interface HeadTags {
  readonly title: string;
  readonly meta: readonly (readonly [name: string, content: string])[];
  readonly canonical: string;
  readonly jsonLd: readonly object[];
}

export const canonicalOf = (path: string): string => SITE_ORIGIN + (path === "/" ? "/" : path.replace(/\/$/, ""));

export function headFor(p: PageMeta): HeadTags {
  const url = canonicalOf(p.path);
  return {
    title: p.title,
    canonical: url,
    meta: [
      ["description", p.description], ["og:title", p.title], ["og:description", p.description], ["og:url", url], ["og:type", p.kind],
      ["og:image", SITE_ORIGIN + p.ogImage], ["twitter:card", "summary_large_image"],
    ],
    // TODO: Organization on "/", BlogPosting on posts (datePublished from content), FAQPage only where the page really is a Q and A.
    jsonLd: [],
  };
}

export const sitemapXml = (pages: readonly PageMeta[]): string =>
  `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${pages
    .map((p) => `<url><loc>${canonicalOf(p.path)}</loc>${p.updated ? `<lastmod>${p.updated}</lastmod>` : ""}</url>`)
    .join("")}</urlset>`;

/** The app is noindex by header (X-Robots-Tag), not just by robots.txt, so a leaked link does not get indexed. */
export const robotsTxt = (): string =>
  ["User-agent: *", "Allow: /", "Disallow: /api/", "Disallow: /print/", "Disallow: /login", "Disallow: /coach", "Disallow: /paper", "Disallow: /apply", "Disallow: /settings", `Sitemap: ${SITE_ORIGIN}/sitemap.xml`].join("\n");

/** Build fails if a landing path has no PageMeta. */
export function assertAllPagesHaveMeta(metas: readonly PageMeta[]): void {
  const have = new Set(metas.map((m) => m.path));
  for (const p of LANDING_PATHS) if (!have.has(p)) throw new Error(`landing path ${p} has no PageMeta`);
}
