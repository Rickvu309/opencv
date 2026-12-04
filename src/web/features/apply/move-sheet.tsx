import { plural } from "@lingui/core/macro"
import { Check } from "lucide-react"
import type { BoardCard } from "../../../domain/apply/job.ts"
import { STAGES, type StageId } from "../../../domain/apply/stages.ts"
import { JOB_PAGE, STAGE_LABELS } from "../../i18n/apply.ts"
import { cx } from "../../ui/cx.ts"
import { Sheet, SheetClose, SheetPopup } from "../../ui/sheet.tsx"
import { useStageCounts } from "./board-view.ts"
import { TONES } from "./tones.ts"

/**
 * Move to on a phone: every stage in board order with its count, and a check on the stage
 * the job is in. `onMove` is the board's one move, so a row gets the same dialog, toast and Undo.
 */
export function MoveSheet({
  card,
  open,
  onOpenChange,
  onMove,
}: {
  card: BoardCard
  open: boolean
  onOpenChange: (open: boolean) => void
  onMove: (to: StageId) => void
}) {
  const counts = useStageCounts()
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetPopup title={JOB_PAGE.moveTo}>
        <ul className="flex flex-col">
          {STAGES.map(({ id, tone }) => {
            const current = id === card.stage
            const count = counts[id]
            return (
              <li key={id}>
                <SheetClose
                  aria-current={current || undefined}
                  aria-label={`${STAGE_LABELS[id]}, ${plural(count, { one: "# job", other: "# jobs" })}`}
                  onClick={() => onMove(id)}
                  className={cx(
                    "flex h-12 w-full items-center gap-3 rounded-10 px-3 text-left text-15 select-none",
                    "transition-[background-color,scale] duration-(--duration-micro) ease-micro active:scale-[0.98] active:bg-pressed motion-reduce:active:scale-100",
                    current ? "bg-chip font-medium text-ink" : "text-ink-secondary",
                  )}
                >
                  <span
                    aria-hidden
                    className={cx("size-2 shrink-0 rounded-full", TONES[tone].dot)}
                  />
                  <span className="min-w-0 flex-1 truncate">{STAGE_LABELS[id]}</span>
                  <span aria-hidden className="text-14 text-ink-muted tabular-nums">
                    {count}
                  </span>
                  <span aria-hidden className="flex size-4 shrink-0 text-ink">
                    {current && <Check className="size-4" strokeWidth={2} />}
                  </span>
                </SheetClose>
              </li>
            )
          })}
        </ul>
      </SheetPopup>
    </Sheet>
  )
}
