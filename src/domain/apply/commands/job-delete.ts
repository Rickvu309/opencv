import { z } from "zod"
import { defineCommand } from "../../change/index.ts"
import { err, ok } from "../../result.ts"
import { JobId, jobAggregate } from "../job.ts"

/** Retires a job with its steps and notes. The linked and sent CVs stay in Paper. */
export const jobDelete = defineCommand({
  name: "job.delete",
  aggregate: jobAggregate,
  input: z.strictObject({ jobId: JobId }),
  coach: { tool: "never" },
  locate: (input) => [input.jobId],
  run(slice, input, ctx) {
    const job = slice.get(input.jobId)
    if (!job) return err({ code: "not_found" })
    return ok({
      next: new Map([[job.id, { ...job, deletedAt: ctx.clock.now }]]),
      result: { jobId: job.id },
    })
  },
})
