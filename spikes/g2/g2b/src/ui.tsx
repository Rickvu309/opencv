import { forwardRef, memo, type ReactNode } from "react"
import { COLOR, LABEL, type Job, type Stage } from "./data.ts"

export const CardBody = memo(function CardBody({ job }: { job: Job }) {
  return (
    <>
      <div className="title">{job.title}</div>
      <div className="meta">
        {job.company} · {job.city}
      </div>
      <div className="foot">
        <span>{job.salary}</span>
        <span>{job.days}d</span>
      </div>
    </>
  )
})

export const ColumnShell = forwardRef<HTMLElement, { stage: Stage; count: number; over: boolean; children: ReactNode }>(
  function ColumnShell({ stage, count, over, children }, ref) {
    return (
      <section ref={ref} className={over ? "col over" : "col"} data-stage={stage} style={{ ["--c" as any]: COLOR[stage] }}>
        <header>
          <i />
          {LABEL[stage]} <span>{count}</span>
        </header>
        <div className="list">{children}</div>
      </section>
    )
  },
)

export const PillShell = forwardRef<HTMLButtonElement, { stage: Stage; count: number; over: boolean }>(function PillShell(
  { stage, count, over },
  ref,
) {
  return (
    <button ref={ref} type="button" className={over ? "pill over" : "pill"} data-pill={stage} style={{ ["--c" as any]: COLOR[stage] }}>
      {LABEL[stage]} <span>{count}</span>
    </button>
  )
})
