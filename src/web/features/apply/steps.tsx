import { Circle, CircleCheck, Plus, X } from "lucide-react"
import { useState } from "react"
import type { Job } from "../../../domain/apply/job.ts"
import type { LocalDate } from "../../../domain/time.ts"
import { JOB_PAGE, stepLabel } from "../../i18n/apply.ts"
import { cx } from "../../ui/cx.ts"
import type { SendJob } from "./job-detail.tsx"

/** The job's checklist (W5.4, W5.12, W5.17): seeded steps first, typed ones after. */
export function Steps({ job, today, send }: { job: Job; today: LocalDate; send: SendJob }) {
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState("")

  const add = () => {
    const label = draft.trim()
    if (label) void send("step.add", { label })
    setDraft("")
  }

  return (
    <section aria-labelledby="job-steps" className="mt-6">
      <h2 id="job-steps" className="text-14 font-semibold text-ink">
        {JOB_PAGE.steps}
      </h2>
      <ul className="mt-2">
        {job.steps.map((step) => {
          const label = stepLabel(step, job, today)
          return (
            <li key={step.id} className="group/step flex items-center gap-2">
              <button
                type="button"
                role="checkbox"
                aria-checked={step.done}
                onClick={() => void send("step.toggle", { stepId: step.id, done: !step.done })}
                className="flex min-h-9 min-w-0 flex-1 items-center gap-2.5 rounded-6 text-left text-15"
              >
                {step.done ? (
                  <CircleCheck aria-hidden className="size-4 shrink-0 text-ink" />
                ) : (
                  <Circle aria-hidden className="size-4 shrink-0 text-ink-muted" />
                )}
                <span
                  className={cx("min-w-0 break-words", step.done ? "text-ink-muted" : "text-ink")}
                >
                  {label}
                </span>
              </button>
              <button
                type="button"
                aria-label={`${JOB_PAGE.removeStep}: ${label}`}
                onClick={() => void send("step.remove", { stepId: step.id })}
                className={cx(
                  "flex size-7 shrink-0 items-center justify-center rounded-6 text-ink-muted opacity-0",
                  "transition-opacity duration-150 ease-micro hover:bg-chip hover:text-ink",
                  "group-hover/step:opacity-100 focus-visible:opacity-100",
                )}
              >
                <X aria-hidden className="size-3.5" />
              </button>
            </li>
          )
        })}
      </ul>
      {adding ? (
        <input
          // biome-ignore lint/a11y/noAutofocus: the person just asked to write a step
          autoFocus
          value={draft}
          maxLength={200}
          aria-label={JOB_PAGE.addStep}
          placeholder={JOB_PAGE.stepPlaceholder}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault()
              add()
            }
            if (e.key === "Escape") {
              e.stopPropagation()
              setAdding(false)
              setDraft("")
            }
          }}
          onBlur={() => {
            add()
            setAdding(false)
          }}
          className="mt-1 h-9 w-full rounded-8 border border-line bg-card px-3 text-15 text-ink outline-none placeholder:text-ink-muted focus:border-focus"
        />
      ) : (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="mt-1 flex h-8 items-center gap-2 rounded-6 pr-2 text-14 text-ink-muted hover:text-ink"
        >
          <Plus aria-hidden className="size-4" />
          {JOB_PAGE.addStep}
        </button>
      )}
    </section>
  )
}
