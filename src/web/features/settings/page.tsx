import type { ReactNode } from "react"
import type { UserId } from "../../../domain/ids.ts"
import { type DataKey, usePersonQuery } from "../../lib/person-query.ts"
import { MainPanel } from "../../shell/main-panel.tsx"
import { cx } from "../../ui/cx.ts"

/** `GET /api/account`: the person, their Plan, preferences and Waitlist spot. */
export type Account = {
  readonly name: string
  readonly email: string
  readonly image: string | null
  readonly plan: "free" | "pro"
  readonly prefs: {
    readonly version: number
    readonly timeZone: string
    readonly startPage: "coach" | "paper" | "apply"
    readonly notifyEmail: boolean
    readonly notifyBrowser: boolean
  }
  readonly waitlist: { readonly email: string } | null
}

export const ACCOUNT: DataKey = ["account"]

export function useAccount(userId: UserId) {
  return usePersonQuery(userId, ACCOUNT, async (request) => {
    const res = await request("/api/account")
    if (!res.ok) throw new Error(`account ${res.status}`)
    return (await res.json()) as Account
  })
}

/** One W6 screen: the title, a line under it, and its groups. */
export function SettingsPage({
  title,
  subtitle,
  aside,
  children,
}: {
  title: string
  subtitle?: ReactNode
  aside?: ReactNode
  children: ReactNode
}) {
  return (
    <MainPanel>
      <div className="mx-auto flex w-[640px] max-w-full flex-col gap-6 px-4 pt-14 pb-10">
        <header className="flex flex-col gap-1">
          <h1 className="text-24 font-semibold text-ink">{title}</h1>
          {(subtitle || aside) && (
            <div className="flex items-center justify-between gap-4 text-14 text-ink-secondary">
              <p>{subtitle}</p>
              {aside}
            </div>
          )}
        </header>
        {children}
      </div>
    </MainPanel>
  )
}

export function Group({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      {label && <h2 className="text-13 font-medium text-ink-secondary">{label}</h2>}
      <div className="flex flex-col divide-y-[0.5px] divide-line-soft rounded-10 border-[0.5px] border-line-soft bg-card">
        {children}
      </div>
    </section>
  )
}

export function Row({
  title,
  hint,
  icon,
  children,
  className,
}: {
  title: ReactNode
  hint?: ReactNode
  icon?: ReactNode
  children?: ReactNode
  className?: string
}) {
  return (
    <div className={cx("flex min-h-[60px] items-center gap-3 px-5 py-3", className)}>
      {icon && (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-8 border-[0.5px] border-line bg-panel text-ink-secondary">
          {icon}
        </span>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-13 font-medium text-ink">{title}</p>
        {hint && <p className="text-12 text-pretty break-words text-ink-muted">{hint}</p>}
      </div>
      {children}
    </div>
  )
}

/** A Pro perk with its check mark. */
export function Perk({ children, filled = false }: { children: ReactNode; filled?: boolean }) {
  return (
    <li className="flex items-center gap-2.5 text-13 text-ink">
      <span
        aria-hidden
        className={cx(
          "flex size-4 shrink-0 items-center justify-center rounded-full",
          filled ? "bg-action text-ink-on-dark" : "text-ink-secondary",
        )}
      >
        <svg
          viewBox="0 0 16 16"
          className="size-3"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M3.5 8.5l3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      {children}
    </li>
  )
}
