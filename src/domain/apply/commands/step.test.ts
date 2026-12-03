import { describe, expect, it } from "vitest"
import type { CommandContext, Slice } from "../../change/index.ts"
import { type CommandId, type UserId, idSourceFor } from "../../ids.ts"
import { DEFAULT_ZONE, type Instant, clockAt } from "../../time.ts"
import { jobActivity } from "../activity.ts"
import type { Job } from "../job.ts"
import { reduceMove } from "../reduce.ts"
import { addedJob } from "./job-add.ts"
import { jobEdit } from "./job-edit.ts"
import { jobSetInterview } from "./job-interview.ts"
import { jobSetOffer } from "./job-offer.ts"
import { stepAdd, stepRemove, stepToggle } from "./step.ts"

const userId = "1f2e3d4c-5b6a-4987-8a6b-5c4d3e2f1a0b" as UserId
const clock = clockAt("2026-11-29T02:30:00.000Z" as Instant, DEFAULT_ZONE)
let n = 0
const ctx = (): CommandContext => ({
  clock,
  ids: idSourceFor(
    userId,
    `6f7a8b9c-0d1e-4f2a-8b3c-4d5e6f7a8b${String(n++).padStart(2, "0")}` as CommandId,
  ),
  actor: { kind: "person", userId },
})

const fresh = () =>
  addedJob(
    { role: "Marketing intern", company: "Lumière", deadline: null, url: null },
    ctx(),
  ) as Job

const move = (job: Job, entry: Parameters<typeof reduceMove>[1]) => {
  const res = reduceMove(job, entry, ctx())
  if (!res.ok) throw new Error(res.error.code)
  return res.value
}

/** Runs a job command the way the dispatcher does and returns the changed job. */
function run<In extends { jobId: string }>(
  command: {
    run(slice: Slice<Job>, input: In, ctx: CommandContext): ReturnType<typeof stepToggle.run>
  },
  job: Job,
  input: Omit<In, "jobId">,
): Job {
  const res = command.run(new Map([[job.id, job]]), { ...input, jobId: job.id } as In, ctx())
  if (!res.ok) throw new Error(res.error.code)
  return res.value.next.get(job.id) ?? job
}

const templates = (job: Job) => job.steps.map((s) => s.template ?? s.label)

describe("steps", () => {
  it("seeds a stage's steps once, however often the job enters it", () => {
    const job = fresh()
    expect(templates(job)).toEqual(["save_post", "tailor_cv", "send_application", "follow_up"])
    const twice = move(move(move(job, { to: "interview" }), { to: "maybe" }), { to: "interview" })
    expect(twice.steps.filter((s) => s.seededFor === "interview")).toHaveLength(2)
    expect(twice.steps.filter((s) => s.seededFor === "maybe")).toHaveLength(4)
  })

  it("keeps earlier steps and their ticks after a move back", () => {
    const job = fresh()
    const ticked = run(stepToggle, job, { stepId: job.steps[0]?.id as string, done: true })
    const offer = move(move(ticked, { to: "interview" }), { to: "offer" })
    const back = move(offer, { to: "interview" })
    expect(templates(back)).toEqual([
      "save_post",
      "tailor_cv",
      "send_application",
      "follow_up",
      "research_company",
      "practise_questions",
      "read_offer",
      "ask_start_date",
      "reply",
    ])
    expect(back.steps[0]?.done).toBe(true)
  })

  it("ticks absolutely, so a replay changes nothing", () => {
    const job = fresh()
    const stepId = job.steps[2]?.id as string
    const ticked = run(stepToggle, job, { stepId, done: true })
    expect(ticked.steps[2]?.done).toBe(true)
    expect(ticked.lastActivityAt).toBe(clock.now)
    expect(run(stepToggle, ticked, { stepId, done: true })).toBe(ticked)
  })

  it("adds a typed step as NFC text after the others and removes it", () => {
    const job = fresh()
    const added = run(stepAdd, job, { label: "  Hỏi về lương  ".normalize("NFD") })
    const last = added.steps.at(-1)
    expect(last).toMatchObject({ template: null, label: "Hỏi về lương", done: false, position: 4 })
    expect(run(stepRemove, added, { stepId: last?.id as string }).steps).toHaveLength(4)
    expect(
      stepAdd.run(new Map([[job.id, job]]), { jobId: job.id, label: " " } as never, ctx()).ok,
    ).toBe(false)
  })
})

describe("job edits", () => {
  it("stores the note in NFC and refuses an empty role", () => {
    const job = fresh()
    const note = "Phỏng vấn với chị Hạnh".normalize("NFD")
    expect(run(jobEdit, job, { patch: { note } }).note).toBe(note.normalize("NFC"))
    expect(
      jobEdit.run(new Map([[job.id, job]]), { jobId: job.id, patch: { role: " " } } as never, ctx())
        .ok,
    ).toBe(false)
  })

  it("adds a round from wall times in the person's zone and edits it in place", () => {
    const job = fresh()
    const input = {
      roundId: null,
      on: "2026-12-03",
      start: "10:00",
      end: "10:45",
      place: "District 1",
      with: "Minh Tran",
    }
    const added = run(jobSetInterview, job, input as never)
    const round = added.interviews[0]
    expect(round).toMatchObject({
      round: 1,
      startsAt: "2026-12-03T03:00:00.000Z",
      endsAt: "2026-12-03T03:45:00.000Z",
      place: "District 1",
      with: "Minh Tran",
    })
    const moved = run(jobSetInterview, added, {
      ...input,
      roundId: round?.id,
      start: "11:00",
      end: "11:30",
    } as never)
    expect(moved.interviews).toHaveLength(1)
    expect(moved.interviews[0]?.startsAt).toBe("2026-12-03T04:00:00.000Z")
    const backwards = jobSetInterview.run(
      new Map([[job.id, job]]),
      { ...input, jobId: job.id, end: "09:00" } as never,
      ctx(),
    )
    expect(backwards.ok).toBe(false)
  })

  it("sets the offer terms and start date", () => {
    const job = fresh()
    const offer = run(jobSetOffer, job, {
      replyBy: "2026-12-06",
      terms: "6 months · 8 million VND a month",
      startsOn: "2027-01-05",
    } as never)
    expect(offer).toMatchObject({
      replyBy: "2026-12-06",
      offerTerms: "6 months · 8 million VND a month",
      offerStartsOn: "2027-01-05",
    })
  })
})

describe("job activity", () => {
  it("reads the add and each change of stage from receipts, newest first", () => {
    const at = (iso: string) => iso as Instant
    const moved = (to: string, when: string) => ({
      at: at(when),
      change: { kind: "updated" as const, fields: [{ path: "stage", before: "maybe", after: to }] },
    })
    const activity = jobActivity(
      [
        { at: at("2026-10-10T02:00:00.000Z"), change: { kind: "created", after: {} } },
        moved("applied", "2026-10-14T02:00:00.000Z"),
        {
          at: at("2026-10-15T02:00:00.000Z"),
          change: { kind: "updated", fields: [{ path: "note", before: "", after: "x" }] },
        },
        moved("interview", "2026-10-20T02:00:00.000Z"),
      ],
      at("2026-10-10T02:00:00.000Z"),
    )
    expect(activity.map((a) => (a.kind === "moved" ? a.to : a.kind))).toEqual([
      "interview",
      "applied",
      "saved",
    ])
  })

  it("falls back to the day the job was saved when no receipt holds its add", () => {
    const createdAt = "2026-11-27T02:00:00.000Z" as Instant
    expect(jobActivity([], createdAt)).toEqual([{ kind: "saved", at: createdAt }])
  })
})
