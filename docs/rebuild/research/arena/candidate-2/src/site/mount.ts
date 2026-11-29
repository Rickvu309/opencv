/**
 * Mount order on the ONE Hono app. Order matters and is derived from `Classified.kind`:
 *   1 host redirect (app.opencv.me -> opencv.me)       4 /api/* via server/http.ts mountApi (registered BEFORE this)
 *   2 legacy redirects (/sign-in -> /login)            5 app shell for APP_PREFIXES, private,no-store, X-Robots-Tag: noindex
 *   3 `/` decideHome                                   6 prerendered landing files from dist/site, real status codes
 *   7 everything else: dist/site/404.html with status 404
 */
import type { Hono } from "hono";
import type { SessionProbe } from "./home";

export interface SiteDeps {
  readonly probe: (req: Request) => Promise<SessionProbe>;
  readonly prerendered: (path: string) => Promise<string | null>;
  readonly appShell: () => Promise<string>;
  readonly blogSlugs: ReadonlySet<string>;
}

export function mountSite(_app: Hono, _deps: SiteDeps): void {
  // TODO: app.use(hostRedirect) ; app.get("/", decideHome) ; app.get("*", classify -> serve) ; app.notFound(404.html)
  // CSP: landing is static HTML with class-based styles (inline `style=` attributes in the old figures become classes at port time),
  //      so landing CSP needs no 'unsafe-inline'. The app CSP differs; two policies chosen by Classified.kind, not one loosened policy.
  throw new Error("not implemented");
}
