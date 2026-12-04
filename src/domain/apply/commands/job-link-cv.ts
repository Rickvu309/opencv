import { z } from "zod"
import { ok } from "../../result.ts"
import { JobId } from "../job.ts"
import { defineJobEdit } from "./job-edit.ts"

/** Links a CV to a job, or unlinks it with null (W5.15). The sent CV never changes. */
export const jobLinkCv = defineJobEdit({
  name: "job.linkCv",
  input: z.strictObject({ jobId: JobId, paperId: z.uuid().nullable() }),
  edit(job, input) {
    return ok(job.cvPaperId === input.paperId ? job : { ...job, cvPaperId: input.paperId })
  },
})
