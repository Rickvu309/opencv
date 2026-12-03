import { z } from "zod"
import { err, ok } from "../../result.ts"
import { toNfc } from "../../text.ts"
import { LocalDate, compareInstants, instantAt } from "../../time.ts"
import { type InterviewRound, JobId } from "../job.ts"
import { defineJobEdit } from "./job-edit.ts"

const WallTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Write the time as HH:MM.")
const Detail = z.string().max(200).nullable()

const clean = (text: string | null) => (text?.trim() ? toNfc(text.trim()) : null)

/**
 * Adds an interview round, or changes one when `roundId` names it. Times are the person's wall
 * clock and become instants here, in their zone, once.
 */
export const jobSetInterview = defineJobEdit({
  name: "job.setInterview",
  input: z.strictObject({
    jobId: JobId,
    roundId: z.uuid().nullable(),
    on: LocalDate,
    start: WallTime,
    end: WallTime.nullable(),
    place: Detail,
    with: Detail,
  }),
  edit(job, input, ctx) {
    const { zone } = ctx.clock
    const startsAt = instantAt(input.on, input.start, zone)
    const endsAt = input.end ? instantAt(input.on, input.end, zone) : null
    if (endsAt && compareInstants(endsAt, startsAt) <= 0)
      return err({
        code: "schema",
        path: "input.end",
        message: "End the interview after it starts.",
      })
    const facts = { startsAt, endsAt, place: clean(input.place), with: clean(input.with) }

    if (input.roundId) {
      const current = job.interviews.find((r) => r.id === input.roundId)
      if (!current) return err({ code: "not_found" })
      const next = { ...current, ...facts }
      const same = (Object.keys(facts) as (keyof typeof facts)[]).every(
        (k) => next[k] === current[k],
      )
      if (same) return ok(job)
      return ok({ ...job, interviews: job.interviews.map((r) => (r.id === current.id ? next : r)) })
    }
    const round: InterviewRound = {
      id: ctx.ids.next<string>(),
      round: job.interviews.reduce((max, r) => Math.max(max, r.round), 0) + 1,
      ...facts,
    }
    return ok({ ...job, interviews: [...job.interviews, round] })
  },
})
