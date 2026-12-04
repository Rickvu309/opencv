import { type StageId, stageSpec } from "../../../domain/apply/stages.ts"
import { STAGE_LABELS } from "../../i18n/apply.ts"
import { cx } from "../../ui/cx.ts"
import { TONES } from "./tones.ts"

/** A folded column: a 44 px pill with the count on top and the label running down (W5.3). */
export function CollapsedColumn({
  stage,
  count,
  onExpand,
}: {
  stage: StageId
  count: number
  onExpand: () => void
}) {
  const tone = TONES[stageSpec(stage).tone]
  return (
    <button
      type="button"
      aria-expanded={false}
      aria-label={`${STAGE_LABELS[stage]}, ${count} ${count === 1 ? "job" : "jobs"}`}
      onClick={onExpand}
      className={cx(
        "flex h-145 w-11 shrink-0 flex-col items-center gap-3 rounded-22 bg-linear-to-b to-transparent pt-4",
        "transition-[filter] duration-150 ease-micro hover:brightness-[0.97] motion-reduce:transition-none",
        tone.tint,
      )}
    >
      <span className={cx("text-14 font-semibold tabular-nums", tone.text)}>{count}</span>
      <span
        className={cx(
          "text-12 font-semibold tracking-[0.14em] uppercase [writing-mode:vertical-rl]",
          tone.text,
        )}
      >
        {STAGE_LABELS[stage]}
      </span>
    </button>
  )
}
