import { t } from "@lingui/core/macro"
import { createFileRoute, notFound } from "@tanstack/react-router"
import type { UserId } from "../../../domain/ids.ts"
import { AccountSettings } from "../../features/settings/account.tsx"
import { Billing } from "../../features/settings/billing.tsx"
import { Preferences } from "../../features/settings/preferences.tsx"
import { Usage } from "../../features/settings/usage.tsx"
import { settingsSection } from "../../shell/settings-nav.tsx"
import { titled } from "../../lib/page-title.ts"

/** `?waitlist=1` opens W6.7 over Billing; the site's waitlist link uses it. */
type SettingsSearch = { waitlist?: 1 }

export const Route = createFileRoute("/_app/settings/$section")({
  head: titled(() => t`Settings`),
  validateSearch: (search: Record<string, unknown>): SettingsSearch =>
    search.waitlist === 1 || search.waitlist === "1" ? { waitlist: 1 } : {},
  beforeLoad: ({ params }) => {
    const section = settingsSection(params.section)
    if (!section) throw notFound()
    return { section }
  },
  component: SettingsRoute,
})

function SettingsRoute() {
  const { section, me } = Route.useRouteContext()
  const { waitlist } = Route.useSearch()
  const userId = me.id as UserId
  switch (section.id) {
    case "preferences":
      return <Preferences userId={userId} />
    case "usage":
      return <Usage />
    case "billing":
      return <Billing userId={userId} waitlistOpen={waitlist === 1} />
    case "account":
      return <AccountSettings userId={userId} />
  }
}
