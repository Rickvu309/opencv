import { z } from "zod"
import { ok } from "../../result.ts"
import { JobId } from "../job.ts"
import { defineJobEdit } from "./job-edit.ts"

/** Links a CV to a job, or unlinks it with null (W5.15). The sent CV never changes. */
export const jobLinkCv = defineJobEdit({
  name: "job.linkCv",
  input: z.strictObject({ jobId: JobId, paperId: z.uuid().nullable() }),
  coach: {
    tool: "derive",
    describe:
      "Link one of the person's CVs to a job, such as the Tailored copy you made for it, or unlink it with null. The CV they sent never changes.",
    policy: () => "auto",
    step: (input) => (input.paperId ? "Linked the CV to the job" : "Unlinked the CV"),
  },
  edit(job, input) {
    return ok(job.cvPaperId === input.paperId ? job : { ...job, cvPaperId: input.paperId })
  },
})
