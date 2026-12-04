import { plural } from "@lingui/core/macro"
import { type StageId, stageSpec } from "../../../domain/apply/stages.ts"
import { STAGE_LABELS } from "../../i18n/apply.ts"
import { cx } from "../../ui/cx.ts"
import { useStageTarget } from "./drag.tsx"
import { TONES } from "./tones.ts"

/**
 * A folded column: a 44 px pill with the count on top and the label running down (W5.3).
 * It takes drops, and while a card hovers it turns solid in its stage tone (W5.6).
 */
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
  const target = useStageTarget<HTMLButtonElement>(stage)
  const face = (className: string) => (
    <>
      <span className={cx("text-14 font-semibold tabular-nums", className)}>{count}</span>
      <span
        className={cx(
          "text-12 font-semibold tracking-[0.14em] uppercase [writing-mode:vertical-rl]",
          className,
        )}
      >
        {STAGE_LABELS[stage]}
      </span>
    </>
  )
  return (
    <button
      ref={target}
      type="button"
      data-stage={stage}
      aria-expanded={false}
      aria-label={`${STAGE_LABELS[stage]}, ${plural(count, { one: "# job", other: "# jobs" })}`}
      onClick={onExpand}
      className={cx(
        "group/pill relative flex h-145 w-11 shrink-0 flex-col items-center gap-3 rounded-22 bg-linear-to-b to-transparent pt-4",
        "transition-[filter] duration-150 ease-micro hover:brightness-[0.97] motion-reduce:transition-none",
        tone.tint,
      )}
    >
      {face(tone.text)}
      <span
        aria-hidden
        className={cx(
          "pointer-events-none absolute inset-0 flex flex-col items-center gap-3 rounded-22 pt-4 opacity-0",
          "transition-opacity duration-150 ease-micro group-data-over/pill:opacity-100 motion-reduce:transition-none",
          tone.dot,
        )}
      >
        {face("text-ink-on-dark")}
      </span>
    </button>
  )
}
