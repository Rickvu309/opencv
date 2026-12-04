import { plural, t } from "@lingui/core/macro"
import { type KeyboardEvent, useLayoutEffect, useRef } from "react"
import { STAGES, STAGE_IDS, type StageId } from "../../../domain/apply/stages.ts"
import { STAGE_LABELS } from "../../i18n/apply.ts"
import { cx } from "../../ui/cx.ts"
import { TONES } from "./tones.ts"

export const stageTabId = (stage: StageId) => `stage-tab-${stage}`
export const stagePanelId = (stage: StageId) => `stage-panel-${stage}`

const KEY_STEPS: Record<string, (at: number, last: number) => number> = {
  ArrowRight: (at, last) => (at === last ? 0 : at + 1),
  ArrowLeft: (at, last) => (at === 0 ? last : at - 1),
  Home: () => 0,
  End: (_, last) => last,
}

const motion = (): ScrollBehavior =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"

/**
 * A phone's row of stage chips, one per stage with its count and color, as a tablist over the
 * stage pages. The current chip scrolls into view. Arrow keys, Home and End pick a stage.
 */
export function StageStrip({
  current,
  counts,
  onSelect,
}: {
  current: StageId
  counts: Readonly<Record<StageId, number>>
  onSelect: (stage: StageId) => void
}) {
  const strip = useRef<HTMLDivElement>(null)
  const placed = useRef(false)

  // Centers the current chip, at once on the first paint and with a glide after.
  useLayoutEffect(() => {
    const row = strip.current
    const chip = row?.querySelector<HTMLElement>(`#${stageTabId(current)}`)
    if (!row || !chip) return
    row.scrollTo?.({
      left: chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2,
      behavior: placed.current ? motion() : "instant",
    })
    placed.current = true
  }, [current])

  const onKeyDown = (event: KeyboardEvent) => {
    const step = KEY_STEPS[event.key]
    if (!step) return
    event.preventDefault()
    const next = STAGE_IDS[step(STAGE_IDS.indexOf(current), STAGE_IDS.length - 1)] as StageId
    onSelect(next)
    document.getElementById(stageTabId(next))?.focus()
  }

  return (
    <div
      ref={strip}
      role="tablist"
      aria-label={t`Stages`}
      onKeyDown={onKeyDown}
      className="relative flex shrink-0 gap-2 overflow-x-auto overscroll-x-contain px-4 py-2 [scrollbar-width:none]"
    >
      {STAGES.map(({ id, tone }) => {
        const selected = id === current
        const count = counts[id]
        return (
          <button
            key={id}
            type="button"
            role="tab"
            id={stageTabId(id)}
            aria-controls={stagePanelId(id)}
            aria-selected={selected}
            aria-label={`${STAGE_LABELS[id]}, ${plural(count, { one: "# job", other: "# jobs" })}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(id)}
            className={cx(
              // 36 px tall, with the strip's padding a 44 px target.
              "relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-14 font-medium whitespace-nowrap select-none",
              "before:absolute before:inset-x-0 before:-inset-y-1",
              "transition-[background-color,color,box-shadow,scale] duration-(--duration-micro) ease-micro active:scale-[0.96] motion-reduce:active:scale-100",
              selected
                ? cx(TONES[tone].text, TONES[tone].soft, "shadow-[inset_0_0_0_1px_currentColor]")
                : "bg-chip text-ink-secondary active:bg-pressed",
            )}
          >
            <span aria-hidden className={cx("size-2 shrink-0 rounded-full", TONES[tone].dot)} />
            {STAGE_LABELS[id]}
            <span
              aria-hidden
              className={cx("font-semibold tabular-nums", !selected && "text-ink-muted")}
            >
              {count}
            </span>
          </button>
        )
      })}
    </div>
  )
}
