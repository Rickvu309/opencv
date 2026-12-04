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

export const JOB_BATCH_MAX = 20

export const JobDraft = z.strictObject({
  role: z.string().max(ROLE_MAX),
  company: z.string().max(COMPANY_MAX),
  deadline: LocalDate.nullable(),
  url: z
    .url({ protocol: /^https?$/ })
    .max(2048)
    .nullable(),
})
export type JobDraft = z.infer<typeof JobDraft>

/** One job from the add form, or a Coach plan's jobs, as one change with one receipt. */
export const JobAddInput = z.strictObject({ jobs: z.array(JobDraft).min(1).max(JOB_BATCH_MAX) })
export type JobAddInput = z.infer<typeof JobAddInput>

/**
 * A new job in Maybe? with its seeded steps. Its id and step ids come from the command id, so
 * the board's optimistic card and the server's row agree. The server assigns `number` on
 * insert; until then it is 0.
 */
export function addedJob(
  input: JobDraft,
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

/** The jobs of one add, in order, or the place of the first draft without a role. */
export function addedJobs(
  input: JobAddInput,
  ctx: { readonly clock: Clock; readonly ids: IdSource },
): { readonly jobs: readonly Job[] } | { readonly missingRole: number } {
  const jobs: Job[] = []
  for (const [i, draft] of input.jobs.entries()) {
    const job = addedJob(draft, ctx)
    if (!job) return { missingRole: i }
    jobs.push(job)
  }
  return { jobs }
}

/**
 * Add jobs to Maybe? (W5.2, W2.6). A missing role refuses with W5.11's sentence; a known link
 * refuses as a duplicate. Undo retires every job of the add at once.
 */
export const jobAdd = defineCommand({
  name: "job.add",
  aggregate: jobAggregate,
  input: JobAddInput,
  coach: {
    tool: "derive",
    describe:
      "Add jobs to the person's Apply board, in Maybe?. Put every job of a plan in one call, so one Undo removes them all. Only add jobs the person named or a post they shared.",
    policy: () => "auto",
    step: (input) =>
      input.jobs.length === 1
        ? "Added a job to Maybe?"
        : `Added ${input.jobs.length} jobs to Maybe?`,
  },
  locate: () => [],
  run(_slice, input, ctx) {
    const added = addedJobs(input, ctx)
    if ("missingRole" in added)
      return err({
        code: "schema",
        path: `input.jobs.${added.missingRole}.role`,
        message: "Add the role to save this job.",
      })
    return ok({
      next: new Map(added.jobs.map((job) => [job.id, job])),
      result: { jobIds: added.jobs.map((job) => job.id) },
    })
  },
})
