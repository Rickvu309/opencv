/** CALLER'S VIEW, public site: what `/` does, how CTAs reach sign-in, how copy is audited. */
import type { SiteModule } from "../site"
import type { AccountModule } from "../account"
import { auditPages, type PageSpec } from "../site/content"
import { parseNext, signInHref } from "../site/shared"

export async function slash(site: SiteModule, account: AccountModule, headers: Headers, search: string) {
  const visitor = await account.visitor(headers)
  const d = site.entry(visitor?.settings ?? null, new URLSearchParams(search))
  return d.kind === "redirect" ? new Response(null, { status: d.status, headers: { location: d.to } }) : site.page("/")
}

/** Old CTAs and bookmarks say /sign-in; the new app says /login. One 301 keeps both alive. */
export function legacyCta(site: SiteModule) {
  return site.legacy("/sign-in?next=/apply") // { to: "/login?next=/apply", status: 301 }
}

/** Landing CTA href: built from the same table the SPA uses, so the two cannot drift. */
export function pricingCta() {
  return signInHref(parseNext("/settings/billing") ?? undefined)
}

export function buildGate(pages: readonly PageSpec[]) {
  const violations = auditPages(pages)
  if (violations.length > 0) throw new Error(violations.map((v) => v.rule).join(","))
}
