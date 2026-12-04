import { t } from "@lingui/core/macro"
import { Circle, CircleCheck, LoaderCircle } from "lucide-react"
import type { RunStep } from "../../../domain/coach/events.ts"
import { stepLine } from "../../i18n/coach.ts"
import { cx } from "../../ui/cx.ts"

const ICON = { size: 15, strokeWidth: 1.5, "aria-hidden": true } as const

/** W2.5: each Run step, done, active or pending, with its detail beside it. */
export function StepList({ steps, id }: { steps: readonly RunStep[]; id?: string }) {
  return (
    <ol id={id} className="ml-[7px] flex flex-col gap-2 border-l border-line py-1 pl-5">
      {steps.map((step) => {
        const { label, detail } = step.copy
          ? stepLine(step.copy)
          : { label: step.label ?? "", detail: step.detail }
        return (
          <li
            key={step.id}
            className="flex min-w-0 items-center gap-2.5 text-14 max-sm:flex-wrap max-sm:items-start max-sm:gap-y-0.5"
          >
            <span
              className={cx(
                "flex shrink-0 max-sm:h-[19px] max-sm:items-center",
                step.status === "pending" ? "text-ink-muted/60" : "text-ink-secondary",
              )}
            >
              {step.status === "done" ? (
                <CircleCheck {...ICON} />
              ) : step.status === "active" ? (
                <LoaderCircle {...ICON} className="animate-spin motion-reduce:animate-none" />
              ) : (
                <Circle {...ICON} />
              )}
            </span>
            <span
              className={cx(
                "truncate max-sm:min-w-0 max-sm:flex-1 max-sm:whitespace-normal max-sm:wrap-break-word",
                step.status === "pending" ? "text-ink-muted" : "text-ink",
                step.status === "done" && "text-ink-body",
              )}
            >
              {label}
            </span>
            {detail && (
              <span className="truncate text-13 text-ink-muted max-sm:basis-full max-sm:ps-[26px] max-sm:whitespace-normal max-sm:wrap-break-word">
                {detail}
              </span>
            )}
            <span className="sr-only">
              {step.status === "done"
                ? t`, done`
                : step.status === "active"
                  ? t`, working`
                  : t`, next`}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
