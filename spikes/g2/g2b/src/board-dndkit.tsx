import { DragDropProvider, useDraggable, useDroppable } from "@dnd-kit/react"
import { memo } from "react"
import { STAGES, useBoard, type BoardProps, type Job, type Stage } from "./data.ts"
import { CardBody, ColumnShell, PillShell } from "./ui.tsx"

const Card = memo(function Card({ job }: { job: Job }) {
  const { ref, isDragging } = useDraggable({ id: job.id })
  return (
    <div ref={ref} className={isDragging ? "card dragging" : "card"} data-card={job.id}>
      <CardBody job={job} />
    </div>
  )
})

const Column = memo(function Column({ stage, jobs }: { stage: Stage; jobs: Job[] }) {
  const { ref, isDropTarget } = useDroppable({ id: stage })
  return (
    <ColumnShell ref={ref} stage={stage} count={jobs.length} over={isDropTarget}>
      {jobs.map((j) => (
        <Card key={j.id} job={j} />
      ))}
    </ColumnShell>
  )
})

const Pill = memo(function Pill({ stage, count }: { stage: Stage; count: number }) {
  const { ref, isDropTarget } = useDroppable({ id: stage })
  return <PillShell ref={ref} stage={stage} count={count} over={isDropTarget} />
})

export function DndKitBoard({ cards, collapsed }: BoardProps) {
  const { byStage, move } = useBoard(cards)
  const open = STAGES.filter((s) => !collapsed.includes(s))
  return (
    <DragDropProvider
      onDragEnd={(event) => {
        const { source, target } = event.operation
        if (event.canceled || !source || !target) return
        move(String(source.id), target.id as Stage)
      }}
    >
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
    </DragDropProvider>
  )
}
