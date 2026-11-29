/**
 * Every URL the product owns, declared once. The web router, the Hono shell, the landing CTAs, the sitemap
 * and the legacy redirects all read this. The old landing's CTAs say /sign-in, the new app says /login: that
 * mismatch cannot happen when the CTA is `ROUTES.login`, and the old spelling is data in LEGACY_REDIRECTS.
 */
export const ROUTES = {
  login: "/login", loginCode: "/login/code", welcome: "/welcome",
  coach: "/coach", paper: "/paper", apply: "/apply", settings: "/settings",
} as const;
export type RouteKey = keyof typeof ROUTES;

/** SPA path prefixes the server will answer with the app shell. Anything else is a real 404. */
export const APP_PREFIXES = [ROUTES.login, ROUTES.welcome, ROUTES.coach, ROUTES.paper, ROUTES.apply, ROUTES.settings] as const;
/** Handled by Hono handlers, never the shell. */
export const SERVER_PREFIXES = ["/api", "/print", "/health", "/assets"] as const;

export const START_PAGES = { coach: ROUTES.coach, paper: ROUTES.paper, apply: ROUTES.apply } as const;
export type StartPage = keyof typeof START_PAGES;
