import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { Check, LoaderCircle } from "lucide-react"
import { useEffect, useState } from "react"
import { cx } from "../../ui/cx.ts"
import { postJson } from "../../lib/session.ts"
import { AuthTitle, ErrorRow, Mark } from "./layout.tsx"

const STEPS = [t`Account created`, t`Workspace ready`, t`Getting your Coach ready`] as const

/** Long enough to read each line, short enough not to stall a first log-in. */
const STEP_MS = 450

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** W1.7: creates the person's defaults, then hands over to the start page. */
export function Welcome({ onReady }: { onReady: (startPath: string) => void }) {
  const [done, setDone] = useState(1)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let live = true
    void (async () => {
      const [res] = await Promise.all([
        postJson("/api/me/setup", {}).catch(() => null),
        pause(STEP_MS),
      ])
      if (!live) return
      if (!res?.ok) return setFailed(true)
      const { startPath } = (await res.json()) as { startPath: string }
      setDone(2)
      await pause(STEP_MS)
      if (!live) return
      setDone(3)
      await pause(STEP_MS / 2)
      if (live) onReady(startPath)
    })()
    return () => {
      live = false
    }
  }, [onReady])

  return (
    <>
      <AuthTitle>
        <Trans>Welcome to</Trans>
        <span className="flex items-center gap-1.5">
          <Mark size={26} />
          <Trans>opencv</Trans>
        </span>
      </AuthTitle>
      <p className="mt-2 text-15 text-ink-secondary">
        <Trans>Setting up your space.</Trans>
      </p>
      <ol className="mt-8 flex flex-col gap-3" aria-live="polite">
        {STEPS.map((label, index) => {
          const state = index < done ? "done" : index === done ? "current" : "waiting"
          return (
            <li
              key={label}
              className={cx(
                "flex items-center gap-2.5 transition-colors duration-150 ease-micro motion-reduce:transition-none",
                state === "current"
                  ? "text-[14.5px] font-medium text-ink"
                  : "text-14 text-ink-muted",
              )}
            >
              <span className="flex size-5 items-center justify-center rounded-full bg-chip">
                {state === "done" ? (
                  <Check aria-hidden className="size-3" />
                ) : state === "current" && !failed ? (
                  <LoaderCircle
                    aria-hidden
                    className="size-3 animate-spin motion-reduce:animate-none"
                  />
                ) : null}
              </span>
              {label}
              {state === "done" && (
                <span className="sr-only">
                  <Trans>, done</Trans>
                </span>
              )}
            </li>
          )
        })}
      </ol>
      {failed && (
        <ErrorRow>
          <Trans>We couldn’t finish setting up. Reload the page to try again.</Trans>
        </ErrorRow>
      )}
    </>
  )
}
