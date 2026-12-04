import { z } from "zod"
import { defineCommand } from "../../change/index.ts"
import { err, ok } from "../../result.ts"
import { JobId, jobAggregate } from "../job.ts"
import { StageEntry, reduceMove } from "../reduce.ts"
import { STAGE, type StageId, stageSpec } from "../stages.ts"

/** Moves to these stages wait for the person's approval when the Coach asks for them. */
const CONFIRMED: ReadonlySet<StageId> = new Set([STAGE.applied, STAGE.closed])

/** Moves a job to a stage. The quiet sweep sends it as the System actor. */
export const jobMove = defineCommand({
  name: "job.move",
  aggregate: jobAggregate,
  input: z.strictObject({ jobId: JobId, entry: StageEntry }),
  coach: {
    tool: "derive",
    describe:
      "Move a job on the person's Apply board to another stage. A move to Applied or Closed waits for the person to approve it, so say you proposed it, not that you did it.",
    policy: (input) => (CONFIRMED.has(input.entry.to) ? "confirm" : "auto"),
    step: (input) => `Moved a job to ${stageSpec(input.entry.to).name}`,
    propose(input, rows) {
      const job = rows.get(input.jobId)
      const what = job ? [job.company, job.role].filter(Boolean).join(" · ") : "this job"
      return `Move ${what} to ${stageSpec(input.entry.to).name}`
    },
  },
  locate: (input) => [input.jobId],
  run(slice, input, ctx) {
    const job = slice.get(input.jobId)
    if (!job) return err({ code: "not_found" })
    const moved = reduceMove(job, input.entry, ctx)
    if (!moved.ok) return moved
    const result = { jobId: job.id, stage: moved.value.stage }
    if (moved.value === job) return ok({ next: new Map(), result })
    return ok({ next: new Map([[job.id, moved.value]]), result })
  },
})
