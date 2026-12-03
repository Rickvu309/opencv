import { Link } from "@tanstack/react-router"
import {
  ArrowLeft,
  CircleUser,
  CreditCard,
  Gauge,
  type LucideIcon,
  SlidersHorizontal,
} from "lucide-react"
import { HrefLink, navItemClass } from "./nav-item.tsx"

export const SETTINGS_SECTIONS = [
  { id: "preferences", label: "Preferences", icon: SlidersHorizontal },
  { id: "usage", label: "Usage & limits", icon: Gauge },
  { id: "billing", label: "Billing", icon: CreditCard },
  { id: "account", label: "Account", icon: CircleUser },
] as const satisfies readonly { id: string; label: string; icon: LucideIcon }[]

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]

export function settingsSection(id: string): SettingsSection | undefined {
  return SETTINGS_SECTIONS.find((s) => s.id === id)
}

const LAST_APP_PATH = "opencv.lastAppPath"

/** Where "Back to app" returns: the last route outside Settings in this tab. */
export function rememberAppPath(href: string) {
  try {
    sessionStorage.setItem(LAST_APP_PATH, href)
  } catch {}
}

function lastAppPath(): string | null {
  try {
    return sessionStorage.getItem(LAST_APP_PATH)
  } catch {
    return null
  }
}

/** W6's nav, which replaces the sidebar while Settings is open. */
export function SettingsNav({ startPath }: { startPath: string }) {
  return (
    <nav aria-label="Settings" className="flex h-full w-[244px] flex-col gap-px p-[10px]">
      <HrefLink href={lastAppPath() ?? startPath} className={navItemClass}>
        <ArrowLeft size={16} strokeWidth={1.5} aria-hidden />
        Back to app
      </HrefLink>
      <p className="mt-3 flex h-6 items-center px-2 text-12 font-medium text-ink-muted">Settings</p>
      {SETTINGS_SECTIONS.map(({ id, label, icon: Icon }) => (
        <Link key={id} to="/settings/$section" params={{ section: id }} className={navItemClass}>
          <Icon size={16} strokeWidth={1.5} aria-hidden />
          {label}
        </Link>
      ))}
    </nav>
  )
}
