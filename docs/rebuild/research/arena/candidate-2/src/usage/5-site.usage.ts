/**
 * USAGE 5: the public site that keeps the old landing.
 *
 * README
 *   - One origin. `classify(path)` is the only router decision; mountSite is derived from its result.
 *   - `/` is decided server-side: `decideHome(probe)`.
 *   - Landing CTAs are `cta("signIn")` (-> /login). Old links `/sign-in` 308 to `/login`.
 *   - Copy that names stages, plans or prices is tokenised; every other sentence carries a verdict; `launchBlockers` fails the build.
 */
import { classify, cta, decideHome, hostRedirect, launchBlockers, render, stage, price, sitemapXml, type Claim, type Figure } from "../site";
import { LANDING_PATHS } from "../site/routes";
import { headFor, type PageMeta } from "../site/seo";

const slugs = new Set(["stop-mass-applying"]);

export const a = classify("/sign-in", slugs);          // { kind:"redirect", to:"/login", status:308 }
export const b = classify("/blog/stop-mass-applying", slugs); // landing
export const c = classify("/definitely-not-a-page", slugs);   // { kind:"notfound" }  -> real 404
export const d = classify("/apply/12", slugs);                 // app
export const e = hostRedirect("app.opencv.me", "/apply/12", "?x=1"); // 308 to https://opencv.me/apply/12?x=1

export const home = decideHome({ s: "valid", startPage: "apply" }); // 302 /apply
export const signedOut = decideHome({ s: "none" });                 // landing, edge-cacheable
export const href = cta("signIn", "pricing");                       // "/login?from=pricing"

// tokenised copy: cannot say "Saved"
export const headline = render(["Move it from ", stage("maybe"), " to ", stage("offer"), ". Pro is ", price("pro"), " a month, waitlist only."]);

const claims: Claim[] = [
  { id: "logos", page: "/", text: "Our users interviewed at Stripe, Figma, Notion...", verdict: { v: "remove", why: "trademark" } },
  { id: "caps", page: "/pricing", text: "Light 10 / Max 5 chats a day", verdict: { v: "rewrite", to: ["Free: limited Coach chats a week"] } },
];
const figures: Figure[] = [{ id: "hero-board", depicts: "old-ui", replacement: { board: "W5.3" }, status: "blocked" }];
export const blockers: readonly string[] = launchBlockers(claims, figures);

const metas: PageMeta[] = LANDING_PATHS.map((path) => ({ path, title: "opencv", description: "", ogImage: "/og/default.png", kind: "website" }));
export const xml = sitemapXml(metas);
export const tags = headFor(metas[0] ?? { path: "/", title: "", description: "", ogImage: "", kind: "website" });
