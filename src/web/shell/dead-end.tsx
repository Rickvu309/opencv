import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { type ErrorComponentProps, Link } from "@tanstack/react-router"
import { type ReactNode, useEffect } from "react"
import { pageTitle } from "../lib/page-title.ts"
import { Button, buttonClass } from "../ui/button.tsx"

/** A page with nowhere to go but out: one heading, one line, and the ways back. */
function DeadEnd({
  title,
  body,
  actions,
}: {
  title: ReactNode
  body: ReactNode
  actions: ReactNode
}) {
  return (
    // Fills the window at the top level, and the content column when a page inside the app shell breaks.
    <main className="grid min-h-0 flex-1 place-items-center bg-surface px-4 py-12 [#root>&]:min-h-dvh">
      <div className="flex max-w-[26rem] flex-col items-center text-center">
        <h1 className="text-24 font-semibold tracking-[-0.01em] text-balance text-ink">{title}</h1>
        <p className="mbs-2 text-15 text-pretty text-ink-secondary">{body}</p>
        <div className="mbs-6 flex flex-wrap justify-center gap-3">{actions}</div>
      </div>
    </main>
  )
}

/** Any route whose render throws lands here. The message stays in the console, never on screen. */
export function AppError({ error }: ErrorComponentProps) {
  useEffect(() => {
    console.error(error)
  }, [error])
  return (
    <DeadEnd
      title={<Trans>Something broke on this page.</Trans>}
      body={<Trans>Reload to try again.</Trans>}
      actions={
        <>
          <Button variant="dark" size="lg" onClick={() => window.location.reload()}>
            <Trans>Reload</Trans>
          </Button>
          {/* A full load, so nothing from the broken page carries over. */}
          <a href="/apply" className={buttonClass("outline", "lg")}>
            <Trans>Go to Apply</Trans>
          </a>
        </>
      }
    />
  )
}

export function NotFound() {
  return (
    <>
      <title>{pageTitle(t`Page not found`)}</title>
      <DeadEnd
        title={<Trans>This page doesn’t exist</Trans>}
        body={<Trans>The link may be old, or the address has a typo.</Trans>}
        actions={
          <Link to="/apply" className={buttonClass("dark", "lg")}>
            <Trans>Go to Apply</Trans>
          </Link>
        }
      />
    </>
  )
}
