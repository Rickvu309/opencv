/**
 * Landing copy that contradicts the new product. Three mechanisms, strongest first:
 *
 * 1. Derive, don't write: the hero board figure renders column labels from domain STAGES and the
 *    stage labels catalog; /pricing renders from domain PLANS. These cannot drift.
 * 2. Delete what cannot be verified: the logo strip (trademarks, unverifiable "interviewed at"),
 *    the 7 stories, the unrendered pitch-page and proof-page figures (1,681 lines).
 * 3. This guard: the prerender fails if any built public HTML matches a retired claim. The list
 *    is hand-written because retired vocabulary is not derivable from anything; each entry names
 *    the archive/v1 source it came from so a reviewer can check it was rewritten, not hidden.
 */
export type RetiredClaim = { readonly pattern: RegExp; readonly why: string; readonly source: string };

export const RETIRED_CLAIMS: readonly RetiredClaim[] = [
  { pattern: /\b(from|joins|in) Saved\b/, why: "Saved is not a stage; new jobs land in Maybe?", source: "landing-copy.ts, figures/phone/apply-scene.tsx" },
  { pattern: /\bInbox\b/, why: "Apply has no Inbox", source: "figures/oc/app-shell.tsx" },
  { pattern: /\b(Pitch|Proof)\b/, why: "products that do not exist", source: "pricing-content.ts, app-shell.tsx" },
  { pattern: /Board, list and calendar/i, why: "only the board exists", source: "pricing-content.ts" },
  { pattern: /Gmail, Calendar, Drive/i, why: "no integrations in v1", source: "pricing-content.ts" },
  { pattern: /billed monthly in USD|by card/i, why: "Pro is waitlist-only; no card payments", source: "pricing-content.ts" },
  { pattern: /\b(daily|per day)\b.*\b(cap|limit|chats|turns)\b/i, why: "quota is weekly", source: "help-copy.ts" },
  { pattern: /\b(Light|Max) mode\b/, why: "no modes", source: "help-copy.ts" },
  { pattern: /granted by hand|stays in English|when turned on/i, why: "Pro waitlist, Vietnamese UI, Google ships", source: "help-copy.ts" },
  { pattern: /two weeks?\b.*\bClosed\b/i, why: "30 quiet days moves to Not now, never to Closed", source: "blog/posts/stop-mass-applying.ts" },
  { pattern: /\b(Stripe|Figma|Notion|Vercel|Airbnb|Shopify|Coinbase)\b/, why: "logo strip removed", source: "landing-copy.ts" },
];

export type Finding = { readonly path: string; readonly claim: RetiredClaim; readonly excerpt: string };

/** Runs on visible text only (tags and attributes stripped), so a class name cannot trip it. */
export function findRetiredClaims(path: string, html: string): readonly Finding[] {
  void path;
  void html;
  throw new Error("not implemented");
}
