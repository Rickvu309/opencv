import { describe, expect, it } from "vitest"
import type { Actor, CommandContext } from "../change/index.ts"
import { type CommandId, type UserId, idSourceFor } from "../ids.ts"
import { DEFAULT_ZONE, type Instant, clockAt } from "../time.ts"
import { jobDelete } from "./commands/job-delete.ts"
import { jobMove } from "./commands/job-move.ts"
import type { BoardCard, Job } from "./job.ts"
import { type StageEntry, moveCard, reduceMove } from "./reduce.ts"
import { STAGES, STAGE_IDS, type StageId, stageSpec } from "./stages.ts"

const userId = "1f2e3d4c-5b6a-4987-8a6b-5c4d3e2f1a0b" as UserId
const clock = clockAt("2026-11-29T02:30:00.000Z" as Instant, DEFAULT_ZONE)
const ctx = (actor: Actor): CommandContext => ({
  clock,
  ids: idSourceFor(actor.userId, "6f7a8b9c-0d1e-4f2a-8b3c-4d5e6f7a8b9c" as CommandId),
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

const paperId = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d"

/** A job standing in a stage with the facts that stage needs, as if it got there earlier. */
function standingIn(stage: StageId): Job {
  const facts = ({
    applied: { appliedOn: "2026-11-10", followUpOn: "2026-11-17" },
    closed: { closedOn: "2026-11-12", closeReason: "not_selected" },
    not_now: { notNowSince: "2026-11-14", notNowWhy: "person" },
  }[stage as string] ?? {}) as Partial<Job>
  return { ...job, stage, ...facts }
}

/** The entry a person sends: a first application names a CV, a return keeps the old one. */
function entryFor(to: StageId, from: Job): StageEntry {
  switch (to) {
    case "applied":
      return {
        to,
        application: from.appliedOn
          ? "keep"
          : { appliedOn: "2026-11-29" as never, sentPaperId: paperId },
      }
    case "closed":
      return { to, reason: "withdrew" }
    default:
      return { to } as StageEntry
  }
}

describe("every stage-to-stage move", () => {
  const pairs = STAGE_IDS.flatMap((from) => STAGE_IDS.map((to) => [from, to] as const))

  it.each(pairs)("%s to %s", (from, to) => {
    const before = standingIn(from)
    const after = move(entryFor(to, before), person, before)

    if (from === to) {
      expect(after).toEqual(to === "closed" ? { ...before, closeReason: "withdrew" } : before)
      return
    }
    expect(after).toMatchObject({ stage: to, stageEnteredAt: clock.now, lastActivityAt: clock.now })
    // Facts of the stage it left stay, so a later return finds them.
    if (before.appliedOn) expect(after.appliedOn).toBe(before.appliedOn)
    if (from === "closed") expect(after.closedOn).toBe(before.closedOn)

    switch (to) {
      case "not_now":
        expect(after).toMatchObject({ notNowSince: "2026-11-29", notNowWhy: "person" })
        break
      case "applied":
        if (before.appliedOn) {
          expect(after).toMatchObject({ followUpOn: before.followUpOn, sentSnapshotId: null })
        } else {
          expect(after).toMatchObject({
            appliedOn: "2026-11-29",
            followUpOn: "2026-12-06",
            sentPaperId: paperId,
          })
          expect(after.sentSnapshotId).toMatch(/^[0-9a-f-]{36}$/)
        }
        break
      case "closed":
        expect(after).toMatchObject({ closedOn: "2026-11-29", closeReason: "withdrew" })
        break
      default:
        break
    }
    const seeded = after.steps.filter((s) => s.seededFor === to).map((s) => s.template)
    expect(seeded).toEqual([...stageSpec(to).seed])
  })

  it("marks the Send step done when the job is marked as applied", () => {
    const maybe = move({ to: "maybe" }, person, { ...job, stage: "not_now" })
    const applied = move(entryFor("applied", maybe), person, maybe)
    expect(applied.steps.find((s) => s.template === "send_application")?.done).toBe(true)
    expect(applied.steps.filter((s) => s.done)).toHaveLength(1)
  })

  it("takes a close reason on a job that is already closed, and keeps its close day", () => {
    const closed = move({ to: "closed", reason: null })
    const reasoned = move({ to: "closed", reason: "missed_deadline" }, person, closed)
    expect(reasoned).toMatchObject({ closedOn: closed.closedOn, closeReason: "missed_deadline" })
    expect(move({ to: "closed", reason: null }, person, reasoned)).toBe(reasoned)
  })

  it("lists every stage once", () => {
    expect(STAGES.map((s) => s.id)).toEqual(STAGE_IDS)
  })
})

describe("moveCard", () => {
  const card: BoardCard = {
    id: job.id,
    version: job.version,
    number: job.number,
    stage: job.stage,
    role: job.role,
    company: job.company,
    deadline: job.deadline,
    cvPaperId: null,
    appliedOn: null,
    followUpOn: null,
    replyBy: null,
    closedOn: null,
    closeReason: null,
    notNowSince: null,
    createdAt: job.createdAt,
    stageEnteredAt: job.stageEnteredAt,
    lastActivityAt: job.lastActivityAt,
    rounds: [],
    cv: null,
  }

  it.each(STAGE_IDS)("draws the server's move to %s on the card", (to) => {
    const res = moveCard(card, entryFor(to, job), person)
    if (!res.ok) throw new Error(res.error.code)
    const server = move(entryFor(to, job))
    expect(res.value).toMatchObject({
      stage: server.stage,
      appliedOn: server.appliedOn,
      followUpOn: server.followUpOn,
      closedOn: server.closedOn,
      closeReason: server.closeReason,
      notNowSince: server.notNowSince,
      stageEnteredAt: server.stageEnteredAt,
    })
  })
})

describe("job commands", () => {
  const run = <I>(
    command: { run: (s: Map<string, Job>, i: I, c: CommandContext) => unknown },
    input: I,
  ) =>
    command.run(new Map([[job.id, job]]), input, person) as {
      ok: boolean
      value: { next: Map<string, Job> }
    }

  it("job.move refuses a job it cannot find and writes nothing for a same-stage move", () => {
    expect(
      jobMove.run(new Map(), { jobId: job.id as never, entry: { to: "offer" } }, person),
    ).toEqual({
      ok: false,
      error: { code: "not_found" },
    })
    expect(run(jobMove, { jobId: job.id as never, entry: { to: "maybe" } }).value.next.size).toBe(0)
  })

  it("job.delete retires the job and keeps its facts", () => {
    const res = run(jobDelete, { jobId: job.id as never })
    expect(res.value.next.get(job.id)).toEqual({ ...job, deletedAt: clock.now })
  })
})
