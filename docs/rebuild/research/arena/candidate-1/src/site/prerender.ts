import type { Finding } from "./copy-guard.ts";
import type { PublicPage } from "./pages.ts";

/**
 * Build step (`pnpm build:site`), after `vite build --ssr src/site/entry-server.tsx`.
 * For each public path: react-dom/static prerender -> dist/site/<path>/index.html with
 *   <title>, meta description, <link rel=canonical href=ORIGIN+path>, og:title/description/url/image,
 *   twitter:card summary_large_image, JSON-LD per page.jsonLd, <html lang="en">.
 * Client JS hydrates; the figures mount client-only (they start at scale(0) and read
 * document.fonts, which crashed a prerender in archive/v1's use-landing-fonts.ts).
 * Also writes 404.html, sitemap.xml (publicPaths with lastmod), robots.txt:
 *   User-agent: *   Allow: /   Disallow: /api/ /apply /paper /coach /settings /login /welcome /_print
 *   Sitemap: https://opencv.me/sitemap.xml
 * Fails the build on any copy-guard finding or any page missing title/description/canonical.
 */
export type PrerenderReport = {
  readonly written: readonly string[];
  readonly findings: readonly Finding[];
  readonly missingMeta: readonly PublicPage["path"][];
};

export async function prerenderSite(outDir: string): Promise<PrerenderReport> {
  void outDir;
  throw new Error("not implemented");
}
