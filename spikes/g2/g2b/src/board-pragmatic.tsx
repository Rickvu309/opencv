import { autoScrollForElements } from "@atlaskit/pragmatic-drag-and-drop-auto-scroll/element"
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine"
import { draggable, dropTargetForElements, monitorForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter"
import { memo, useEffect, useRef, useState } from "react"
const AUTOSCROLL = new URLSearchParams(location.search).get("autoscroll") !== "0"
import { STAGES, useBoard, type BoardProps, type Job, type Stage } from "./data.ts"
import { CardBody, ColumnShell, PillShell } from "./ui.tsx"

const Card = memo(function Card({ job }: { job: Job }) {
  const ref = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState(false)
  useEffect(
    () =>
      draggable({
        element: ref.current!,
        getInitialData: () => ({ id: job.id }),
        onDragStart: () => setDragging(true),
        onDrop: () => setDragging(false),
      }),
    [job.id],
  )
  return (
    <div ref={ref} className={dragging ? "card dragging" : "card"} data-card={job.id}>
      <CardBody job={job} />
    </div>
  )
})

function useTarget<T extends HTMLElement>(stage: Stage, scroll: boolean) {
  const ref = useRef<T>(null)
  const [over, setOver] = useState(false)
  useEffect(() => {
    const el = ref.current!
    const list = el.querySelector<HTMLElement>(".list")
    return combine(
      dropTargetForElements({
        element: el,
        getData: () => ({ stage }),
        onDragEnter: () => setOver(true),
        onDragLeave: () => setOver(false),
        onDrop: () => setOver(false),
      }),
      ...(scroll && AUTOSCROLL && list ? [autoScrollForElements({ element: list })] : []),
    )
  }, [stage, scroll])
  return { ref, over }
}

const Column = memo(function Column({ stage, jobs }: { stage: Stage; jobs: Job[] }) {
  const { ref, over } = useTarget<HTMLElement>(stage, true)
  return (
    <ColumnShell ref={ref} stage={stage} count={jobs.length} over={over}>
      {jobs.map((j) => (
        <Card key={j.id} job={j} />
      ))}
    </ColumnShell>
  )
})

const Pill = memo(function Pill({ stage, count }: { stage: Stage; count: number }) {
  const { ref, over } = useTarget<HTMLButtonElement>(stage, false)
  return <PillShell ref={ref} stage={stage} count={count} over={over} />
})

export function PragmaticBoard({ cards, collapsed }: BoardProps) {
  const { byStage, move } = useBoard(cards)
  useEffect(
    () =>
      monitorForElements({
        onDrop: ({ source, location }) => {
          const target = location.current.dropTargets[0]
          if (!target) return
          move(source.data.id as string, target.data.stage as Stage)
        },
      }),
    [move],
  )
  const open = STAGES.filter((s) => !collapsed.includes(s))
  return (
    <div className="board">
      <div className="pills">
        {collapsed.map((s) => (
          <Pill key={s} stage={s} count={byStage[s].length} />
        ))}
      </div>
      <div className="cols">
        {open.map((s) => (
          <Column key={s} stage={s} jobs={byStage[s]} />
        ))}
      </div>
    </div>
  )
}
