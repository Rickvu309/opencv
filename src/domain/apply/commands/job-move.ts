import { z } from "zod"
import { defineCommand } from "../../change/index.ts"
import { err, ok } from "../../result.ts"
import { JobId, jobAggregate } from "../job.ts"
import { StageEntry, reduceMove } from "../reduce.ts"

/** Moves a job to a stage. The quiet sweep sends it as the System actor. */
export const jobMove = defineCommand({
  name: "job.move",
  aggregate: jobAggregate,
  input: z.strictObject({ jobId: JobId, entry: StageEntry }),
  coach: { tool: "never" },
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
