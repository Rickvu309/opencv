import type { ReactNode } from "react"

/** The rounded panel right of the sidebar, with the 44 px header when it has a title. */
export function MainPanel({
  title,
  actions,
  children,
}: {
  title?: ReactNode
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-8 border-[0.5px] border-line-soft bg-panel">
      {title !== undefined && (
        <header className="flex h-11 shrink-0 items-center gap-2 border-b border-rule px-4">
          <h1 className="min-w-0 flex-1 truncate text-13 font-medium text-ink">{title}</h1>
          {actions}
        </header>
      )}
      <div className="min-h-0 flex-1 overflow-auto">{children}</div>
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
