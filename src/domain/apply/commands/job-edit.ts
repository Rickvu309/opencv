import { z } from "zod"
import { type CoachExposure, type CommandContext, defineCommand } from "../../change/index.ts"
import { type Refusal, type Result, err, ok } from "../../result.ts"
import { toNfc } from "../../text.ts"
import { LocalDate } from "../../time.ts"
import { type Job, JobId, jobAggregate } from "../job.ts"
import { COMPANY_MAX, ROLE_MAX } from "./job-add.ts"

export const NOTE_MAX = 20_000

/**
 * A command that changes one live job. The changed job counts as the person's activity, so
 * it stops being quiet. Returning the same job writes nothing and leaves no receipt.
 */
export function defineJobEdit<
  const Name extends string,
  In extends { readonly jobId: JobId },
>(spec: {
  readonly name: Name
  readonly input: z.ZodType<In>
  readonly coach?: CoachExposure<In, Job>
  edit(job: Job, input: In, ctx: CommandContext): Result<Job, Refusal>
}) {
  return defineCommand({
    name: spec.name,
    aggregate: jobAggregate,
    input: spec.input,
    coach: spec.coach ?? { tool: "never" },
    locate: (input) => [input.jobId],
    run(slice, input, ctx) {
      const job = slice.get(input.jobId)
      if (!job || job.deletedAt) return err({ code: "not_found" })
      const edited = spec.edit(job, input, ctx)
      if (!edited.ok) return edited
      const result = { jobId: job.id }
      if (edited.value === job) return ok({ next: new Map(), result })
      const next = { ...edited.value, lastActivityAt: ctx.clock.now }
      return ok({ next: new Map([[job.id, next]]), result })
    },
  })
}

export const JobPatch = z
  .strictObject({
    role: z.string().max(ROLE_MAX),
    company: z.string().max(COMPANY_MAX),
    deadline: LocalDate.nullable(),
    note: z.string().max(NOTE_MAX),
  })
  .partial()

/** Edits a job's role, company, deadline or note. Text is stored in NFC. */
export const jobEdit = defineJobEdit({
  name: "job.edit",
  input: z.strictObject({ jobId: JobId, patch: JobPatch }),
  edit(job, { patch }) {
    const next: Job = {
      ...job,
      ...(patch.role !== undefined && { role: toNfc(patch.role.trim()) }),
      ...(patch.company !== undefined && { company: toNfc(patch.company.trim()) }),
      ...(patch.deadline !== undefined && { deadline: patch.deadline }),
      ...(patch.note !== undefined && { note: toNfc(patch.note) }),
    }
    if (!next.role)
      return err({
        code: "schema",
        path: "input.patch.role",
        message: "Add the role to save this job.",
      })
    const same =
      next.role === job.role &&
      next.company === job.company &&
      next.deadline === job.deadline &&
      next.note === job.note
    return ok(same ? job : next)
  },
})
