/**
 * The kept landing (ported from archive/v1 features/landing, about, help, blog) as its own Vite
 * entry under src/site/. It imports nothing from src/web; it may import src/domain tables
 * (STAGES, PLANS) so its figures and pricing cannot contradict the product.
 *
 * This manifest is the one list of public pages. It drives the prerender script (one HTML file
 * per entry), sitemap.xml, the Hono router, canonical URLs and the copy guard. A page that is not
 * here is a 404, not a soft 200.
 */
export type PublicPage = {
  readonly path: "/" | `/${string}`;
  readonly title: string;
  readonly description: string;
  /** kept: ported page, copy revised; new: did not exist in archive/v1. */
  readonly origin: "kept" | "new";
  readonly jsonLd: "organization_and_app" | "article" | "none";
  readonly sitemap: { readonly priority: number; readonly changefreq: "weekly" | "monthly" | "yearly" } | null;
};

export const PUBLIC_PAGES = [
  { path: "/", title: "opencv. Get your butt in your dream seat.", description: "An AI career coach for students in Vietnam: tailor your CV and track every application.", origin: "kept", jsonLd: "organization_and_app", sitemap: { priority: 1, changefreq: "weekly" } },
  { path: "/pricing", title: "opencv. Pricing", description: "Free to start. Pro is on a waitlist.", origin: "kept", jsonLd: "none", sitemap: { priority: 0.8, changefreq: "monthly" } },
  { path: "/about", title: "opencv. About", description: "Why opencv exists.", origin: "kept", jsonLd: "none", sitemap: { priority: 0.5, changefreq: "yearly" } },
  { path: "/help", title: "opencv. Help", description: "How Apply, Paper and Coach work.", origin: "kept", jsonLd: "none", sitemap: { priority: 0.6, changefreq: "monthly" } },
  { path: "/blog", title: "opencv. Blog", description: "Notes on applying for internships and first jobs.", origin: "kept", jsonLd: "none", sitemap: { priority: 0.6, changefreq: "weekly" } },
  // W1.1's footer links Terms and Privacy; archive/v1 never had them (old #652). Sign-in cannot launch without them.
  { path: "/terms", title: "opencv. Terms", description: "Terms of use.", origin: "new", jsonLd: "none", sitemap: { priority: 0.2, changefreq: "yearly" } },
  { path: "/privacy", title: "opencv. Privacy", description: "How opencv handles your data.", origin: "new", jsonLd: "none", sitemap: { priority: 0.2, changefreq: "yearly" } },
  // /stories is NOT kept: 7 named people with outcome stats and no record they are real customers.
] as const satisfies readonly PublicPage[];

/** Blog posts keep their slugs from archive/v1 (7 posts). Each becomes /blog/<slug> with Article JSON-LD. */
export type BlogPost = { readonly slug: string; readonly title: string; readonly description: string; readonly publishedOn: string; readonly updatedOn: string };
export declare const BLOG_POSTS: readonly BlogPost[];

export const ORIGIN = "https://opencv.me";

/** Every prerendered path. sitemap.xml lists exactly these, robots.txt allows exactly these. */
export function publicPaths(): readonly string[] {
  return [...PUBLIC_PAGES.map((p) => p.path), ...BLOG_POSTS.map((p) => `/blog/${p.slug}`)];
}

/** The CTA target in every kept component. The old components linked "/sign-in"; they now import this. */
export const SIGN_IN_HREF = "/login";
