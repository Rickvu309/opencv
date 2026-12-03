import { z } from "zod"
import { defineCommand } from "../../change/index.ts"
import { err, ok } from "../../result.ts"
import { toNfc } from "../../text.ts"
import type { IdSource } from "../../ids.ts"
import { type Clock, LocalDate } from "../../time.ts"
import { type Job, type JobId, jobAggregate } from "../job.ts"
import { seedSteps } from "../reduce.ts"
import { DEFAULT_STAGE } from "../stages.ts"

export const ROLE_MAX = 200
export const COMPANY_MAX = 200

export const JobAddInput = z.strictObject({
  role: z.string().max(ROLE_MAX),
  company: z.string().max(COMPANY_MAX),
  deadline: LocalDate.nullable(),
  url: z
    .url({ protocol: /^https?$/ })
    .max(2048)
    .nullable(),
})
export type JobAddInput = z.infer<typeof JobAddInput>

/**
 * A new job in Maybe? with its seeded steps. Its id and step ids come from the command id, so
 * the board's optimistic card and the server's row agree. The server assigns `number` on
 * insert; until then it is 0.
 */
export function addedJob(
  input: JobAddInput,
  ctx: { readonly clock: Clock; readonly ids: IdSource },
): Job | null {
  const role = toNfc(input.role.trim())
  if (!role) return null
  const { now } = ctx.clock
  const job: Job = {
    id: ctx.ids.next<JobId>(),
    version: 0,
    deletedAt: null,
    number: 0,
    stage: DEFAULT_STAGE,
    role,
    company: toNfc(input.company.trim()),
    deadline: input.deadline,
    url: input.url,
    cvPaperId: null,
    appliedOn: null,
    sentPaperId: null,
    sentSnapshotId: null,
    followUpOn: null,
    replyBy: null,
    offerTerms: null,
    offerStartsOn: null,
    closedOn: null,
    closeReason: null,
    notNowSince: null,
    notNowWhy: null,
    note: "",
    steps: [],
    interviews: [],
    stageEnteredAt: now,
    lastActivityAt: now,
    createdAt: now,
  }
  return { ...job, steps: seedSteps([], DEFAULT_STAGE, ctx) }
}

/** Add a job (W5.2). A missing role refuses with W5.11's sentence; a known link refuses as a duplicate. */
export const jobAdd = defineCommand({
  name: "job.add",
  aggregate: jobAggregate,
  input: JobAddInput,
  coach: { tool: "never" },
  locate: () => [],
  run(_slice, input, ctx) {
    const job = addedJob(input, ctx)
    if (!job)
      return err({ code: "schema", path: "input.role", message: "Add the role to save this job." })
    return ok({ next: new Map([[job.id, job]]), result: { jobId: job.id } })
  },
})
