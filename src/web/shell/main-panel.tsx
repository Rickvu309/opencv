import { t } from "@lingui/core/macro"
import { ChevronLeft, PanelLeft } from "lucide-react"
import type { ReactNode } from "react"
import { IconButton } from "../ui/button.tsx"
import { cx } from "../ui/cx.ts"
import { HrefLink } from "./nav-item.tsx"
import { sidebar, useSidebarHidden } from "./sidebar-state.ts"

/** Where a phone page's back chevron goes, named by the page it returns to. */
export type PanelBack = { readonly href: string; readonly label: string }

/** The phone header's back chevron: a 44 px target with the page it returns to beside it. */
export function BackLink({ href, label }: PanelBack) {
  return (
    <HrefLink
      href={href}
      aria-label={t`Back to ${label}`}
      className="-ml-2 inline-flex h-11 min-w-11 shrink-0 items-center gap-0.5 rounded-10 pr-2 text-15 font-medium text-ink-secondary transition-[background-color] duration-(--duration-micro) ease-micro select-none active:bg-pressed"
    >
      <ChevronLeft size={22} strokeWidth={1.75} aria-hidden />
      {label}
    </HrefLink>
  )
}

/** Folds the sidebar away or brings it back. Desktop only; phones have the tab bar. */
export function SidebarToggle() {
  const hidden = useSidebarHidden()
  return (
    <IconButton
      label={hidden ? t`Show sidebar` : t`Hide sidebar`}
      icon={<PanelLeft size={16} strokeWidth={1.75} />}
      onClick={() => sidebar.toggle()}
      className="size-7 rounded-6 text-ink-meta hover:bg-chip hover:text-ink max-sm:hidden"
    />
  )
}

/**
 * The page right of the sidebar: a 56 px header with the sidebar toggle, the title (or a
 * breadcrumb) and the page's actions, then the page. On phones the header is the page's bar:
 * a larger title, and `back` as a chevron. Desktop never shows `back`, since its sidebar is
 * the way back.
 */
export function MainPanel({
  title,
  actions,
  back,
  children,
}: {
  title?: ReactNode
  actions?: ReactNode
  back?: PanelBack
  children: ReactNode
}) {
  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-card max-sm:pt-[env(safe-area-inset-top,0px)]">
      <header
        className={cx(
          "flex h-14 shrink-0 items-center gap-2 border-b border-rule pr-4 pl-4",
          "max-sm:h-13 max-sm:pr-2",
          title === undefined && !back && "max-sm:hidden",
        )}
      >
        <SidebarToggle />
        {back && (
          <span className="contents sm:hidden">
            <BackLink {...back} />
          </span>
        )}
        {title !== undefined && (
          <h1 className="min-w-0 flex-1 truncate text-14 font-medium text-ink max-sm:text-18 max-sm:font-semibold">
            {title}
          </h1>
        )}
        {title === undefined && <span className="flex-1" />}
        {actions}
      </header>
      <div className="min-h-0 flex-1 overflow-auto max-sm:overscroll-contain">{children}</div>
    </main>
  )
}

export function PanelEmpty({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full min-h-40 items-center justify-center p-6 text-center text-14 text-ink-muted">
      {children}
    </div>
  )
}
