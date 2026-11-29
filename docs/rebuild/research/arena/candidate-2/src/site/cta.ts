/**
 * Every landing call to action is a typed key, never a path string. The old landing's `Link to="/sign-in"` (8 files) becomes
 * `href={cta("signIn")}`, which resolves to ROUTES.login. Two ways to spell sign-in cannot coexist.
 */
import { ROUTES } from "../core/routes";

const CTAS = { signIn: ROUTES.login, getStarted: ROUTES.login, openApp: ROUTES.apply } as const;
export type CtaKey = keyof typeof CTAS;

/** `from` lets funnel analytics (old issue #57) see which page converted without a second URL. Path-only `next` is validated by the login route. */
export function cta(key: CtaKey, from?: string): string {
  return from ? `${CTAS[key]}?from=${encodeURIComponent(from)}` : CTAS[key];
}
