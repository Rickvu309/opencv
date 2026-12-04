import { type ReactNode, useEffect, useEffectEvent, useLayoutEffect, useRef } from "react"
import { STAGE_IDS, type StageId } from "../../../domain/apply/stages.ts"
import { StageStrip, stagePanelId, stageTabId } from "./stage-strip.tsx"

const motion = (): ScrollBehavior =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"

/**
 * The board on a phone: the stage strip over one full-width page per stage. The pages swipe
 * with the browser's own scroll snapping. A swipe that settles on a page picks its stage, and
 * picking a stage scrolls to its page, so the strip, the pages and the URL agree.
 */
export function StagePager({
  current,
  counts,
  onSelect,
  page,
}: {
  current: StageId
  counts: Readonly<Record<StageId, number>>
  onSelect: (stage: StageId) => void
  page: (stage: StageId) => ReactNode
}) {
  const pager = useRef<HTMLDivElement>(null)
  const placed = useRef(false)
  const index = STAGE_IDS.indexOf(current)

  useLayoutEffect(() => {
    const element = pager.current
    if (!element) return
    const left = index * element.clientWidth
    // A swipe already left the pages here; only a picked stage needs the scroll.
    if (Math.abs(element.scrollLeft - left) >= 1)
      element.scrollTo?.({ left, behavior: placed.current ? motion() : "instant" })
    placed.current = true
  }, [index])

  const settle = useEffectEvent(() => {
    const element = pager.current
    if (!element || element.clientWidth === 0) return
    const stage = STAGE_IDS[Math.round(element.scrollLeft / element.clientWidth)]
    if (stage && stage !== current) onSelect(stage)
  })

  // `scrollend` where the browser has it; elsewhere a scroll that rests for 120 ms.
  useEffect(() => {
    const element = pager.current
    if (!element) return
    if ("onscrollend" in window) {
      element.addEventListener("scrollend", settle)
      return () => element.removeEventListener("scrollend", settle)
    }
    let timer = 0
    const onScroll = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(settle, 120)
    }
    element.addEventListener("scroll", onScroll, { passive: true })
    return () => {
      window.clearTimeout(timer)
      element.removeEventListener("scroll", onScroll)
    }
  }, [])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <StageStrip current={current} counts={counts} onSelect={onSelect} />
      <div
        ref={pager}
        className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none]"
      >
        {STAGE_IDS.map((stage) => (
          <section
            key={stage}
            role="tabpanel"
            id={stagePanelId(stage)}
            aria-labelledby={stageTabId(stage)}
            // Pages off screen stay out of the tab order and the screen reader's reach.
            inert={stage !== current}
            className="w-full shrink-0 snap-start snap-always overflow-y-auto overscroll-y-contain px-4 pt-1 pb-6"
          >
            {page(stage)}
          </section>
        ))}
      </div>
    </div>
  )
}
