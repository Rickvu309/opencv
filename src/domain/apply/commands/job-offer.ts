import { z } from "zod"
import { ok } from "../../result.ts"
import { toNfc } from "../../text.ts"
import { LocalDate } from "../../time.ts"
import { JobId } from "../job.ts"
import { defineJobEdit } from "./job-edit.ts"

/** Sets the offer's reply-by date, its terms and the start date. */
export const jobSetOffer = defineJobEdit({
  name: "job.setOffer",
  input: z.strictObject({
    jobId: JobId,
    replyBy: LocalDate.nullable(),
    terms: z.string().max(300).nullable(),
    startsOn: LocalDate.nullable(),
  }),
  edit(job, input) {
    const offerTerms = input.terms?.trim() ? toNfc(input.terms.trim()) : null
    const { replyBy, startsOn: offerStartsOn } = input
    if (
      job.replyBy === replyBy &&
      job.offerTerms === offerTerms &&
      job.offerStartsOn === offerStartsOn
    )
      return ok(job)
    return ok({ ...job, replyBy, offerTerms, offerStartsOn })
  },
})
