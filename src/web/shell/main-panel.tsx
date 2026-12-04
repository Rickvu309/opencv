import { t } from "@lingui/core/macro"
import { ChevronLeft } from "lucide-react"
import type { ReactNode } from "react"
import { cx } from "../ui/cx.ts"
import { HrefLink } from "./nav-item.tsx"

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

/**
 * The rounded panel right of the sidebar, with the 44 px header when it has a title. On phones
 * it fills the screen and the header is the page's bar: a larger title under the status bar,
 * and `back` as a chevron. Desktop never shows `back`, since its sidebar is the way back.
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
    <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-8 border-[0.5px] border-line-soft bg-panel max-sm:rounded-none max-sm:border-0">
      {(title !== undefined || back) && (
        <header
          className={cx(
            "flex h-11 shrink-0 items-center gap-2 border-b border-rule px-4",
            "max-sm:box-content max-sm:h-13 max-sm:pt-[env(safe-area-inset-top,0px)] max-sm:pr-2",
            title === undefined && "sm:hidden",
          )}
        >
          {back && (
            <span className="contents sm:hidden">
              <BackLink {...back} />
            </span>
          )}
          {title !== undefined && (
            <h1 className="min-w-0 flex-1 truncate text-13 font-medium text-ink max-sm:text-18 max-sm:font-semibold">
              {title}
            </h1>
          )}
          {actions}
        </header>
      )}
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
