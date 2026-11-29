import type { Context, Env, Hono } from "hono";
import { LEGACY_REDIRECTS, type StartPage, isAppPath, startPath } from "../domain/routes.ts";
import { ORIGIN, publicPaths } from "../site/pages.ts";

/** Signed-in check for routing only. Never throws; never blocks longer than `budgetMs`. */
export type SessionPeek = (headers: Headers) => Promise<{ readonly startPage: StartPage } | null>;

export type SiteDeps = {
  readonly peek: SessionPeek;
  /** Prerendered public HTML by path ("/" -> dist/site/index.html), loaded once at boot. */
  readonly pages: ReadonlyMap<string, string>;
  readonly notFoundHtml: string;
  /** dist/web/index.html, the SPA shell. */
  readonly spaHtml: string;
  readonly dev: boolean;
};

/**
 * One origin, https://opencv.me. app.opencv.me and www are 301s to it, path and query kept.
 * Why one origin and not two hosts: `/` must decide signed-in vs signed-out on the server in one
 * request; with two hosts that needs a session cookie scoped to .opencv.me (shared with the
 * landing host) or a cross-host round trip, which is the 1.6 s first paint archive/v1 measured.
 *
 * Route order (first match wins):
 *   host canonicalization -> /health, /version.txt -> /api/* -> /assets/* (immutable)
 *   -> LEGACY_REDIRECTS (301) -> GET / (below) -> public pages -> /sitemap.xml, /robots.txt
 *   -> /login* while signed in (302 to start page) -> app prefixes (SPA shell)
 *   -> 404 page with status 404
 */
export function mountSite<E extends Env>(app: Hono<E>, deps: SiteDeps): void {
  app.use("*", async (c, next) => {
    const host = c.req.header("host") ?? "";
    if (host === "app.opencv.me" || host === "www.opencv.me") {
      const url = new URL(c.req.url);
      return c.redirect(`${ORIGIN}${url.pathname}${url.search}`, 301);
    }
    await next();
  });

  for (const { from, to } of LEGACY_REDIRECTS) {
    app.get(from, (c) => c.redirect(`${to}${new URL(c.req.url).search}`, 301));
  }

  /**
   * `/`: signed in -> 302 to the start page, `Cache-Control: private, no-store` so Cloudflare
   * never caches the redirect. Signed out (or the session check failed or timed out) -> the
   * landing, `Cache-Control: public, max-age=0, s-maxage=300`. Cloudflare's cache rule bypasses
   * the cache when the session cookie is present, so a signed-in visitor never gets the cached
   * landing. Failing open to the landing means a DB blip shows marketing, never a blank page.
   */
  app.get("/", async (c) => {
    const session = await deps.peek(c.req.raw.headers);
    if (session) {
      c.header("Cache-Control", "private, no-store");
      return c.redirect(startPath(session.startPage), 302);
    }
    return servePage(c, deps, "/");
  });

  for (const path of publicPaths()) {
    if (path === "/") continue;
    app.get(path, (c) => servePage(c, deps, path));
  }

  app.get("/login/*", (c) => loginOrStart(c, deps));
  app.get("/login", (c) => loginOrStart(c, deps));

  app.get("*", (c) => {
    if (isAppPath(c.req.path, deps.dev)) {
      c.header("Cache-Control", "no-cache");
      c.header("X-Robots-Tag", "noindex");
      return c.html(deps.spaHtml);
    }
    return c.html(deps.notFoundHtml, 404);
  });
}

function servePage(c: Context, deps: SiteDeps, path: string): Response {
  const html = deps.pages.get(path);
  if (html === undefined) return c.html(deps.notFoundHtml, 404);
  c.header("Cache-Control", "public, max-age=0, s-maxage=300");
  return c.html(html);
}

async function loginOrStart(c: Context, deps: SiteDeps): Promise<Response> {
  const session = await deps.peek(c.req.raw.headers);
  if (session) {
    c.header("Cache-Control", "private, no-store");
    return c.redirect(startPath(session.startPage), 302);
  }
  c.header("Cache-Control", "no-cache");
  return c.html(deps.spaHtml);
}
