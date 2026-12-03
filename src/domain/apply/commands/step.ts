import { z } from "zod"
import { err, ok } from "../../result.ts"
import { toNfc } from "../../text.ts"
import { JobId } from "../job.ts"
import { defineJobEdit } from "./job-edit.ts"

export const STEP_MAX = 200

/** Appends a step the person typed. It is stored as text, not as a template key. */
export const stepAdd = defineJobEdit({
  name: "step.add",
  input: z.strictObject({ jobId: JobId, label: z.string().max(STEP_MAX) }),
  edit(job, input, ctx) {
    const label = toNfc(input.label.trim())
    if (!label)
      return err({ code: "schema", path: "input.label", message: "Write the step first." })
    const position = job.steps.reduce((max, s) => Math.max(max, s.position), -1) + 1
    const step = {
      id: ctx.ids.next<string>(),
      position,
      template: null,
      label,
      done: false,
      seededFor: null,
    }
    return ok({ ...job, steps: [...job.steps, step] })
  },
})

/** Ticks or unticks a step. `done` is absolute, so a replay lands in the same state. */
export const stepToggle = defineJobEdit({
  name: "step.toggle",
  input: z.strictObject({ jobId: JobId, stepId: z.uuid(), done: z.boolean() }),
  edit(job, input) {
    const step = job.steps.find((s) => s.id === input.stepId)
    if (!step) return err({ code: "not_found" })
    if (step.done === input.done) return ok(job)
    return ok({
      ...job,
      steps: job.steps.map((s) => (s.id === step.id ? { ...s, done: input.done } : s)),
    })
  },
})

export const stepRemove = defineJobEdit({
  name: "step.remove",
  input: z.strictObject({ jobId: JobId, stepId: z.uuid() }),
  edit(job, input) {
    if (!job.steps.some((s) => s.id === input.stepId)) return ok(job)
    return ok({ ...job, steps: job.steps.filter((s) => s.id !== input.stepId) })
  },
})
