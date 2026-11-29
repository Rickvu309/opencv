/*
 * USAGE: the public site and the app on one origin.
 *
 *   GET https://opencv.me/              signed out -> kept landing (prerendered, cacheable)
 *   GET https://opencv.me/              signed in  -> 302 /apply (or the start page), no-store
 *   GET https://opencv.me/sign-in?x=1   -> 301 /login?x=1   (every old CTA and bookmark)
 *   GET https://opencv.me/login         signed in  -> 302 start page
 *   GET https://app.opencv.me/apply     -> 301 https://opencv.me/apply
 *   GET https://opencv.me/apply/12      -> SPA shell, noindex
 *   GET https://opencv.me/nope          -> 404.html, status 404 (archive/v1 returned 200)
 */
import type { Auth } from "better-auth";
import { buildApp } from "../server/app.ts";
import { prerenderSite } from "../site/prerender.ts";

export async function build(outDir: string) {
  const report = await prerenderSite(outDir);
  if (report.findings.length > 0 || report.missingMeta.length > 0) throw new Error("site build refused: retired claims or missing meta");
  return report;
}

export function boot(auth: Auth, pages: ReadonlyMap<string, string>, notFoundHtml: string, spaHtml: string) {
  return buildApp(auth, { pages, notFoundHtml, spaHtml, dev: false }, async () => "apply");
}
