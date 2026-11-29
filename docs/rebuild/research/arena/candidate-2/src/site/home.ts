/**
 * What `/` does. Decided on the server from the request's cookie; the browser never runs a session check to choose a page
 * (the old landing waited ~1.6 s for it, landing-report L32).
 *
 *   no session cookie            -> landing, no DB touched, edge-cacheable
 *   cookie, valid session        -> 302 to the person's start page (ROUTES via START_PAGES), private,no-store
 *   cookie, invalid or expired   -> landing, and Set-Cookie clears it (so the next visit is cheap again)
 */
import { START_PAGES, type StartPage } from "../core/routes";

export type SessionProbe =
  | { readonly s: "none" }
  | { readonly s: "valid"; readonly startPage: StartPage }
  | { readonly s: "invalid" };

export type HomeDecision =
  | { readonly kind: "landing"; readonly clearCookie: boolean }
  | { readonly kind: "redirect"; readonly to: string; readonly status: 302 };

export function decideHome(p: SessionProbe): HomeDecision {
  switch (p.s) {
    case "none": return { kind: "landing", clearCookie: false };
    case "invalid": return { kind: "landing", clearCookie: true };
    case "valid": return { kind: "redirect", to: START_PAGES[p.startPage], status: 302 };
  }
}

/** Cookie presence is the cheap pre-check; only a present cookie costs a session lookup. Name comes from Better Auth's config, not a literal here. */
export const hasSessionCookie = (cookieHeader: string | null, cookieName: string): boolean =>
  cookieHeader !== null && cookieHeader.split(";").some((c) => c.trim().startsWith(cookieName + "="));
