import {
  draggable,
  dropTargetForElements,
  monitorForElements,
} from "@atlaskit/pragmatic-drag-and-drop/element/adapter"
import { type RefObject, useEffect, useEffectEvent, useRef } from "react"
import { type StageId, StageId as StageIdSchema } from "../../../domain/apply/stages.ts"

// Pointer moves with Pragmatic drag and drop and the browser's own drag preview. Hover and
// drag state go straight onto data attributes, so a drag re-renders nothing: the column's
// and the pill's highlight is an overlay whose opacity CSS flips (gate G2b).

const JOB = "opencv-job"

/** Makes a card draggable while `enabled`. While dragged it carries `data-dragging`. */
export function useDraggableJob(
  ref: RefObject<HTMLElement | null>,
  jobId: string,
  enabled: boolean,
) {
  useEffect(() => {
    const element = ref.current
    if (!element || !enabled) return
    return draggable({
      element,
      getInitialData: () => ({ [JOB]: jobId }),
      onDragStart: () => element.setAttribute("data-dragging", ""),
      onDrop: () => element.removeAttribute("data-dragging"),
    })
  }, [ref, jobId, enabled])
}

/** Makes an expanded column or a collapsed pill a drop target. While hovered it carries `data-over`. */
export function useStageTarget<T extends HTMLElement>(stage: StageId): RefObject<T | null> {
  const ref = useRef<T>(null)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const leave = () => element.removeAttribute("data-over")
    return dropTargetForElements({
      element,
      canDrop: ({ source }) => typeof source.data[JOB] === "string",
      getData: () => ({ stage }),
      onDragEnter: () => element.setAttribute("data-over", ""),
      onDragLeave: leave,
      onDrop: leave,
    })
  }, [stage])
  return ref
}

/** Calls `onDrop` with the job and the stage it was dropped on. */
export function useJobDrop(onDrop: (jobId: string, stage: StageId) => void) {
  const drop = useEffectEvent(onDrop)
  useEffect(
    () =>
      monitorForElements({
        onDrop: ({ source, location }) => {
          const jobId = source.data[JOB]
          const stage = StageIdSchema.safeParse(location.current.dropTargets[0]?.data.stage)
          if (typeof jobId === "string" && stage.success) drop(jobId, stage.data)
        },
      }),
    [],
  )
}
