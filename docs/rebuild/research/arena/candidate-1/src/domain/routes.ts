/**
 * Who owns a URL path on the one origin (opencv.me). Hono's router, the SPA fallback, robots.txt
 * and the route-tree test all read this; the kept landing's page list lives in site/pages.ts and
 * a test asserts the two never overlap.
 */
export const APP_PREFIXES = ["/coach", "/paper", "/apply", "/settings", "/login", "/welcome"] as const;
export const DEV_APP_PREFIXES = ["/dev"] as const; // /dev/kit, development builds only
export const INTERNAL_PREFIXES = ["/api", "/health", "/assets", "/version.txt", "/_print"] as const;

/**
 * Old URLs that must keep working. `/sign-in` is where every kept-landing CTA and every old
 * bookmark points; the new app's route is `/login`. 301 keeps the query (`redirect=`).
 * TODO: complete from archive/v1's router (old app paths such as /jobs, /inbox, /pitch).
 */
export const LEGACY_REDIRECTS: readonly { readonly from: string; readonly to: string }[] = [
  { from: "/sign-in", to: "/login" },
  { from: "/inbox", to: "/apply" },
  { from: "/jobs", to: "/apply" },
];

export type StartPage = "coach" | "paper" | "apply";
export function startPath(start: StartPage): `/${StartPage}` {
  return `/${start}`;
}

export function isAppPath(path: string, dev: boolean): boolean {
  const prefixes: readonly string[] = dev ? [...APP_PREFIXES, ...DEV_APP_PREFIXES] : APP_PREFIXES;
  return prefixes.some((p) => path === p || path.startsWith(`${p}/`));
}
