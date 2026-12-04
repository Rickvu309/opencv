import { describe, expect, it } from "vitest"
import type { Actor, CommandContext } from "../change/index.ts"
import { type CommandId, type UserId, idSourceFor } from "../ids.ts"
import { DEFAULT_ZONE, type Instant, clockAt } from "../time.ts"
import type { Job } from "./job.ts"
import { reduceMove } from "./reduce.ts"

const userId = "1f2e3d4c-5b6a-4987-8a6b-5c4d3e2f1a0b" as UserId
const clock = clockAt("2026-11-29T02:30:00.000Z" as Instant, DEFAULT_ZONE)
const ctx = (actor: Actor): CommandContext => ({
  clock,
  ids: idSourceFor("6f7a8b9c-0d1e-4f2a-8b3c-4d5e6f7a8b9c" as CommandId),
  actor,
})
const person = ctx({ kind: "person", userId })
const sweep = ctx({ kind: "system", userId, job: "quiet_sweep" })

const job: Job = {
  id: "0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e",
  version: 3,
  deletedAt: null,
  number: 12,
  stage: "maybe",
  role: "Marketing intern",
  company: "Lumière",
  deadline: null,
  url: null,
  cvPaperId: null,
  appliedOn: null,
  sentPaperId: null,
  followUpOn: null,
  replyBy: null,
  closedOn: null,
  closeReason: null,
  notNowSince: null,
  notNowWhy: null,
  note: "",
  steps: [],
  interviews: [],
  stageEnteredAt: "2026-10-01T02:00:00.000Z" as Instant,
  lastActivityAt: "2026-10-01T02:00:00.000Z" as Instant,
  createdAt: "2026-10-01T02:00:00.000Z" as Instant,
}
const move = (entry: Parameters<typeof reduceMove>[1], context = person, from = job) => {
  const res = reduceMove(from, entry, context)
  if (!res.ok) throw new Error(res.error.code)
  return res.value
}

describe("reduceMove", () => {
  it("records a quiet move to Not now without counting it as activity", () => {
    const moved = move({ to: "not_now" }, sweep)
    expect(moved).toMatchObject({ stage: "not_now", notNowSince: "2026-11-29", notNowWhy: "quiet" })
    expect(moved.lastActivityAt).toBe(job.lastActivityAt)
    expect(move({ to: "not_now" })).toMatchObject({
      notNowWhy: "person",
      lastActivityAt: clock.now,
    })
  })

  it("sets the follow-up a week after the application and keeps it on a move back", () => {
    const applied = move({
      to: "applied",
      application: { appliedOn: "2026-11-20" as never, sentPaperId: null },
    })
    expect(applied).toMatchObject({ appliedOn: "2026-11-20", followUpOn: "2026-11-27" })
    const back = move(
      { to: "applied", application: "keep" },
      person,
      move({ to: "maybe" }, person, applied),
    )
    expect(back).toMatchObject({ stage: "applied", appliedOn: "2026-11-20" })
    expect(reduceMove(job, { to: "applied", application: "keep" }, person).ok).toBe(false)
  })

  it("seeds a stage's steps once and changes nothing on a move to the same stage", () => {
    const interview = move({ to: "interview" })
    const again = move({ to: "interview" }, person, move({ to: "offer" }, person, interview))
    expect(again.steps.filter((s) => s.seededFor === "interview").map((s) => s.template)).toEqual([
      "research_company",
      "practise_questions",
    ])
    expect(move({ to: "maybe" })).toBe(job)
  })
})
