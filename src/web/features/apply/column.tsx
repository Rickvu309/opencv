import { ChevronDown } from "lucide-react"
import { useState } from "react"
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
import { JobCard } from "./job-card.tsx"
import { TONES } from "./tones.ts"

/** An open column, 340 px wide. Its header folds it back into a pill. */
export function Column({
  stage,
  cards,
  clock,
  onCollapse,
}: {
  stage: StageId
  cards: readonly BoardCard[]
  clock: Clock
  onCollapse: () => void
}) {
  const tone = TONES[stageSpec(stage).tone]
  const [showAll, setShowAll] = useState(false)
  const shown = showAll ? cards : cards.slice(0, COLUMN_PAGE)
  const hidden = cards.length - shown.length
  const note = COLUMN_NOTES[stage]
  const label = STAGE_LABELS[stage]

  return (
    <section aria-label={label} className="flex w-85 shrink-0 flex-col">
      <h2>
        <button
          type="button"
          aria-expanded
          aria-label={`${label}, ${cards.length} ${cards.length === 1 ? "job" : "jobs"}`}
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
      {note && <p className="mt-1 text-center text-12 text-ink-muted">{note}</p>}
      {cards.length === 0 && stage === DEFAULT_STAGE ? (
        <p className="mt-3.5 rounded-14 border border-line bg-card px-6 py-5 text-center text-13 text-ink-muted">
          {EMPTY_HINT}
        </p>
      ) : (
        <ul className="mt-3.5 flex flex-col gap-3.5">
          {shown.map((card) => (
            <JobCard key={card.id} card={card} clock={clock} />
          ))}
        </ul>
      )}
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="mx-auto mt-3 flex h-8 items-center gap-1 rounded-6 px-2 text-13 text-ink-secondary hover:bg-chip hover:text-ink"
        >
          {hidden} more
          <ChevronDown aria-hidden className="size-3.5" />
        </button>
      )}
    </section>
  )
}
