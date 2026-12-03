import { Check } from "lucide-react"
import type { BoardCard } from "../../../domain/apply/job.ts"
import { STAGES } from "../../../domain/apply/stages.ts"
import { JOB_PAGE, STAGE_LABELS } from "../../i18n/apply.ts"
import { cx } from "../../ui/cx.ts"
import { useBoardActions } from "./card-menu.tsx"
import { TONES } from "./tones.ts"

/**
 * W5.4's Move to rail: every stage in board order, the current one filled in its tone. Each
 * button sends the board's one move, so it gets the same dialog, toast and Undo as a drag.
 */
export function MoveRail({ card }: { card: BoardCard }) {
  const actions = useBoardActions()
  return (
    <nav aria-labelledby="move-to" className="w-45 shrink-0 pt-1">
      <h2 id="move-to" className="text-13 text-ink-muted">
        {JOB_PAGE.moveTo}
      </h2>
      <ul className="mt-2 flex flex-col gap-2">
        {STAGES.map(({ id, tone }) => {
          const current = id === card.stage
          return (
            <li key={id}>
              <button
                type="button"
                aria-current={current ? "step" : undefined}
                onClick={() => actions.move(card, id)}
                className={cx(
                  "flex h-9 w-full items-center justify-between rounded-full px-3.5 text-14",
                  "transition-[background-color,transform] duration-150 ease-micro active:scale-[0.98]",
                  current
                    ? cx(TONES[tone].fill, "font-medium text-ink-on-dark")
                    : "border border-line bg-card text-ink hover:bg-chip",
                )}
              >
                {STAGE_LABELS[id]}
                {current && <Check aria-hidden className="size-4" />}
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
