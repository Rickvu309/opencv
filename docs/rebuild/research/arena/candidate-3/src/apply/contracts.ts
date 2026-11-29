import { z } from "zod"
import { contract } from "../kernel/surface"
import type { JobId, LocalDate, PaperId } from "../kernel/ids"
import { StageEntrySchema } from "./stages"

const jobId = z.string().min(1).transform((s) => s as JobId)
const paperId = z.string().min(1).transform((s) => s as PaperId)
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform((s) => s as LocalDate)

/**
 * Payload schemas and Coach policy for Apply. No commandId here: a person's rides in the
 * Idempotency-Key header, the Coach's is derived from (runId, toolUseId).
 * `ApplyContracts` is the one list. The facade type, the HTTP mount and the tool builder are all
 * keyed by it with exhaustiveness checks, so adding an operation here without a handler fails the build.
 */
export const applyContracts = {
  move: contract({
    input: z.object({ jobId, entry: StageEntrySchema }),
    // Applied and Closed need a person's click: they freeze a CV or end a search.
    coach: (i) => (i.entry.to === "applied" || i.entry.to === "closed" ? "confirm" : "auto"),
    describe: "Move a job to another stage.",
  }),
  add: contract({
    input: z.object({
      jobs: z.array(z.object({ role: z.string().min(1), company: z.string().min(1), deadline: date.nullable(), url: z.string().url().nullable(), postText: z.string().nullable() })).min(1).max(25),
    }),
    // One call, one receipt: "added 10" is one undo. Always a proposal card: adding is cheap to
    // undo but a Coach that fills the board unasked is the surprise W2.6 must not cause.
    coach: "confirm",
    describe: "Add one or more jobs to Maybe?.",
  }),
  edit: contract({
    input: z.object({ jobId, patch: z.object({ role: z.string().optional(), company: z.string().optional(), deadline: date.nullable().optional(), note: z.string().optional() }) }),
    coach: (i) => (i.patch.role !== undefined || i.patch.company !== undefined || i.patch.deadline !== undefined ? "confirm" : "auto"),
    describe: "Edit a job's fields or note.",
  }),
  setInterview: contract({
    input: z.object({ jobId, round: z.number().int().min(1), startsAt: z.string().nullable(), place: z.string().nullable(), with: z.string().nullable() }),
    coach: "auto",
    describe: "Set an interview round.",
  }),
  setOffer: contract({
    input: z.object({ jobId, replyBy: date.nullable(), startsOn: date.nullable(), terms: z.string().nullable() }),
    coach: "auto",
    describe: "Set offer details.",
  }),
  linkCv: contract({
    input: z.object({ jobId, paperId: paperId.nullable() }),
    coach: "auto",
    describe: "Link a Paper to a job as its CV.",
  }),
  addStep: contract({ input: z.object({ jobId, label: z.string().min(1) }), coach: "auto", describe: "Add a step." }),
  toggleStep: contract({ input: z.object({ jobId, stepId: z.string(), done: z.boolean() }), coach: "auto", describe: "Tick or untick a step." }),
  removeStep: contract({ input: z.object({ jobId, stepId: z.string() }), coach: "auto", describe: "Remove a step." }),
  /** Tailor = duplicate the Paper and link the copy, as one idempotent saga owned by Apply. */
  tailorCopy: contract({ input: z.object({ jobId, sourcePaperId: paperId }), coach: "auto", describe: "Copy a Paper for this job and link the copy." }),
  /** "never": no Coach tool is generated. The person's board has the method; the Coach's board type does not. */
  delete: contract({ input: z.object({ jobId }), coach: "never", describe: "Delete a job." }),
} as const

export type ApplyContracts = typeof applyContracts
export type ApplyKey = keyof ApplyContracts
