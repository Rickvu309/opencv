/**
 * ONE ORIGIN. The kept landing and the app are both served by the same Hono process on https://opencv.me.
 * Why not two hosts (as production archive/v1 does today): the session cookie stays first-party with no Domain attribute,
 * Google's OAuth redirect URI is registered once, `/` can decide signed-in vs signed-out server-side on one cookie,
 * and the old bug where app.opencv.me/blog served a duplicate public page cannot exist. `app.opencv.me` becomes a 308 to the same path on opencv.me.
 *
 * Classification is a pure function over ONE table; the Hono mount order is derived from its result kinds.
 */
import { APP_PREFIXES, ROUTES, SERVER_PREFIXES } from "../core/routes";

export const SITE_ORIGIN = "https://opencv.me";
export const LEGACY_APP_HOST = "app.opencv.me";

/** Prerendered public pages. `blog/$slug` pages are appended from the content list at build time. */
export const LANDING_PATHS = ["/", "/pricing", "/about", "/help", "/stories", "/blog", "/terms", "/privacy"] as const;
export type LandingPath = (typeof LANDING_PATHS)[number];

/**
 * Old URL -> new URL. Data, not code. A test asserts every `to` is a ROUTES value or a landing path,
 * and a second test crawls archive/v1's router for paths missing from this table (TODO: enumerate; landing-report only proves /sign-in).
 */
export const LEGACY_REDIRECTS: Readonly<Record<string, string>> = {
  "/sign-in": ROUTES.login,
  "/sign-up": ROUTES.login,
  "/signin": ROUTES.login,
};

export type Classified =
  | { readonly kind: "landing"; readonly path: string }
  | { readonly kind: "app" }
  | { readonly kind: "server" }
  | { readonly kind: "redirect"; readonly to: string; readonly status: 301 | 308 }
  | { readonly kind: "notfound" };

const startsWithSegment = (path: string, prefix: string): boolean => path === prefix || path.startsWith(prefix + "/");

export function classify(path: string, blogSlugs: ReadonlySet<string>): Classified {
  const legacy = LEGACY_REDIRECTS[path];
  if (legacy !== undefined) return { kind: "redirect", to: legacy, status: 308 };
  if (SERVER_PREFIXES.some((p) => startsWithSegment(path, p))) return { kind: "server" };
  if ((LANDING_PATHS as readonly string[]).includes(path)) return { kind: "landing", path };
  if (path.startsWith("/blog/") && blogSlugs.has(path.slice("/blog/".length))) return { kind: "landing", path };
  if (APP_PREFIXES.some((p) => startsWithSegment(path, p))) return { kind: "app" };
  return { kind: "notfound" }; // a REAL 404 with the landing's 404 page. Not the SPA shell with 200 (plan OC-01 lane 5 asks for that: D-22).
}

/** Host policy runs before everything: the old app host is a pure redirect. */
export function hostRedirect(host: string, path: string, search: string): { readonly to: string; readonly status: 308 } | null {
  return host === LEGACY_APP_HOST ? { to: `${SITE_ORIGIN}${path}${search}`, status: 308 } : null;
}

export type CachePolicy =
  | { readonly edge: "cache"; readonly header: string }          // landing for signed-out visitors
  | { readonly edge: "bypass"; readonly header: "private, no-store" }; // app shell, redirects, anything cookie-dependent

/**
 * Cloudflare does not honour `Vary: Cookie`. The `/` response differs by cookie, so the edge rule MUST be:
 * "bypass cache when the session cookie is present", and the origin sets private,no-store on every redirect. D-23.
 */
export const cachePolicyFor = (c: Classified, signedIn: boolean): CachePolicy =>
  c.kind === "landing" && !signedIn ? { edge: "cache", header: "public, max-age=300, s-maxage=3600" } : { edge: "bypass", header: "private, no-store" };
