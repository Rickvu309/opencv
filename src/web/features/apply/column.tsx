import { plural, t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { ChevronDown } from "lucide-react"
import { type ReactNode, useState } from "react"
import type { BoardCard } from "../../../domain/apply/job.ts"
import {
  COLUMN_PAGE,
  DEFAULT_STAGE,
  type StageId,
  stageSpec,
} from "../../../domain/apply/stages.ts"
import type { Clock } from "../../../domain/time.ts"
import { COLUMN_NOTES, EMPTY_HINT, STAGE_LABELS } from "../../i18n/apply.ts"
import { cx } from "../../ui/cx.ts"
import { useStageTarget } from "./drag.tsx"
import { JobCard } from "./job-card.tsx"
import { TONES } from "./tones.ts"

/** The card that last landed, and a count so a second landing flashes again. */
export type Landing = { readonly jobId: string; readonly n: number }

/**
 * An open column, 340 px wide, and a drop target. Its header folds it back into a pill. A
 * column with no `onCollapse` is a phone's full-width page, named by the stage strip above it.
 */
export function Column({
  stage,
  cards,
  clock,
  landing,
  onCollapse,
  top,
}: {
  stage: StageId
  cards: readonly BoardCard[]
  clock: Clock
  landing: Landing | null
  onCollapse?: () => void
  /** Maybe? holds the Add a job box above its cards. */
  top?: ReactNode
}) {
  const target = useStageTarget<HTMLElement>(stage)
  const tone = TONES[stageSpec(stage).tone]
  const [showAll, setShowAll] = useState(false)
  const shown = showAll ? cards : cards.slice(0, COLUMN_PAGE)
  const hidden = cards.length - shown.length
  const note = COLUMN_NOTES[stage]
  const label = STAGE_LABELS[stage]

  return (
    <section
      ref={target}
      aria-label={label}
      className={cx(
        "group/col relative flex shrink-0 flex-col pb-3",
        onCollapse ? "min-h-145 w-85" : "w-full",
      )}
    >
      <span
        aria-hidden
        className={cx(
          "pointer-events-none absolute -inset-x-2 -top-1 bottom-0 rounded-18 border-2 border-current opacity-0",
          "bg-current/5 transition-opacity duration-150 ease-micro group-data-over/col:opacity-100 motion-reduce:transition-none",
          tone.text,
        )}
      />
      {onCollapse && (
        <h2>
          <button
            type="button"
            aria-expanded
            aria-label={`${label}, ${plural(cards.length, { one: "# job", other: "# jobs" })}`}
            onClick={onCollapse}
            className={cx(
              "flex h-7 w-full items-center justify-center gap-2 rounded-6 text-12 font-semibold tracking-[0.14em] uppercase",
              "transition-colors duration-150 ease-micro hover:bg-chip motion-reduce:transition-none",
              tone.text,
            )}
          >
            <span aria-hidden className={cx("size-2 rounded-full", tone.dot)} />
            {label}
          </button>
        </h2>
      )}
      {note && <p className="mt-1 text-center text-12 text-ink-muted">{note}</p>}
      {top && <div className="mt-3.5">{top}</div>}
      {cards.length === 0 && stage === DEFAULT_STAGE ? (
        <p
          className={cx(
            "text-center text-13 text-ink-muted",
            top ? "mt-3" : "mt-3.5 rounded-14 border border-line bg-card px-6 py-5",
          )}
        >
          {EMPTY_HINT}
        </p>
      ) : cards.length === 0 && !onCollapse ? (
        <p className="mt-3.5 rounded-14 border border-line bg-card px-6 py-5 text-center text-13 text-ink-muted">
          {t`No jobs in ${label}.`}
        </p>
      ) : (
        <ul className="mt-3.5 flex flex-col gap-3.5">
          {shown.map((card) => (
            <JobCard
              key={card.id}
              card={card}
              clock={clock}
              landed={landing?.jobId === card.id ? landing.n : 0}
            />
          ))}
        </ul>
      )}
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="mx-auto mt-3 flex h-8 items-center gap-1 rounded-6 px-2 text-13 text-ink-secondary hover:bg-chip hover:text-ink"
        >
          <Trans>{hidden} more</Trans>
          <ChevronDown aria-hidden className="size-3.5" />
        </button>
      )}
    </section>
  )
}
