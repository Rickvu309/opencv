import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { Link } from "@tanstack/react-router"
import {
  ArrowLeft,
  CircleUser,
  CreditCard,
  Gauge,
  type LucideIcon,
  SlidersHorizontal,
} from "lucide-react"
import { lastAppPath } from "../lib/session.ts"
import { HrefLink, navItemClass } from "./nav-item.tsx"

export const SETTINGS_SECTIONS = [
  { id: "preferences", label: t`Preferences`, icon: SlidersHorizontal },
  { id: "usage", label: t`Usage & limits`, icon: Gauge },
  { id: "billing", label: t`Billing`, icon: CreditCard },
  { id: "account", label: t`Account`, icon: CircleUser },
] as const satisfies readonly { id: string; label: string; icon: LucideIcon }[]

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]

export function settingsSection(id: string): SettingsSection | undefined {
  return SETTINGS_SECTIONS.find((s) => s.id === id)
}

/** W6's nav, which replaces the sidebar while Settings is open. */
export function SettingsNav({ startPath }: { startPath: string }) {
  return (
    <nav aria-label={t`Settings`} className="flex h-full w-[244px] flex-col gap-px p-[10px]">
      <HrefLink href={lastAppPath() ?? startPath} className={navItemClass}>
        <ArrowLeft size={16} strokeWidth={1.5} aria-hidden />
        <Trans>Back to app</Trans>
      </HrefLink>
      <p className="mt-3 flex h-6 items-center px-2 text-12 font-medium text-ink-muted">
        <Trans>Settings</Trans>
      </p>
      {SETTINGS_SECTIONS.map(({ id, label, icon: Icon }) => (
        <Link key={id} to="/settings/$section" params={{ section: id }} className={navItemClass}>
          <Icon size={16} strokeWidth={1.5} aria-hidden />
          {label}
        </Link>
      ))}
    </nav>
  )
}
