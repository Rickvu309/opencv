// Resolves an apply-*.json fixture against a day, so the boards' relative dates ("saved 2
// days ago", "closes in 3 days") hold whenever the fixture is seeded. `pnpm seed` and the
// domain tests share it. Day fields are offsets from today; negative is in the past.
import type { BoardCard } from "../../src/domain/apply/job.ts"
import {
  type CloseReason,
  DEFAULT_STAGE,
  STAGES,
  type StageId,
  stageSpec,
} from "../../src/domain/apply/stages.ts"
import { uuidV5 } from "../../src/domain/ids.ts"
import {
  type Clock,
  DEFAULT_ZONE,
  type Instant,
  type LocalDate,
  addDays,
  clockAt,
  instantAt,
} from "../../src/domain/time.ts"

export type FixtureJob = {
  readonly number: number
  readonly stage: string
  readonly role: string
  readonly company: string
  readonly saved: number
  readonly activity?: number
  readonly entered?: number
  readonly deadline?: number
  readonly applied?: number
  readonly followUp?: number
  readonly replyBy?: number
  readonly closed?: number
  readonly reason?: string
  readonly notNow?: number
  readonly why?: string
  readonly rounds?: readonly {
    readonly round: number
    readonly on: number
    readonly at: string
    readonly until?: string
    readonly place?: string
    readonly with?: string
  }[]
  readonly offerTerms?: string
  /** An offset like the other days, or a fixed date when the board names one ("Jan 5"). */
  readonly startsOn?: number | string
  readonly note?: string
  /** The checklist as drawn. Without it, the job gets its stages' seeded steps. */
  readonly steps?: readonly FixtureStep[]
  readonly cv?: string
}

export type FixtureStep = {
  readonly template?: string
  readonly label?: string
  readonly done?: boolean
}

export type ResolvedStep = {
  template: string | null
  label: string | null
  done: boolean
  seededFor: string | null
}

export type ApplyFixture = {
  readonly email: string
  readonly name: string
  /** CV titles created as Papers; the ones listed in `deletedCvs` are deleted after linking. */
  readonly cvs?: readonly string[]
  readonly deletedCvs?: readonly string[]
  readonly jobs: readonly FixtureJob[]
}

export type ResolvedJob = {
  number: number
  stage: string
  role: string
  company: string
  deadline: LocalDate | null
  appliedOn: LocalDate | null
  followUpOn: LocalDate | null
  replyBy: LocalDate | null
  closedOn: LocalDate | null
  closeReason: string | null
  notNowSince: LocalDate | null
  notNowWhy: "person" | "quiet" | null
  offerTerms: string | null
  offerStartsOn: LocalDate | null
  note: string
  steps: ResolvedStep[]
  rounds: {
    round: number
    startsAt: Instant
    endsAt: Instant | null
    place: string | null
    with: string | null
  }[]
  createdAt: Instant
  stageEnteredAt: Instant
  lastActivityAt: Instant
  cv: string | null
}

export function resolveJobs(fixture: ApplyFixture, now: Instant): ResolvedJob[] {
  const { today } = clockAt(now, DEFAULT_ZONE)
  const day = (offset: number | undefined) => (offset === undefined ? null : addDays(today, offset))
  const at = (offset: number, time = "09:00") =>
    instantAt(addDays(today, offset), time, DEFAULT_ZONE)

  return fixture.jobs.map((job) => {
    const activity = job.activity ?? job.saved
    const appliedOn = day(job.applied)
    return {
      number: job.number,
      stage: job.stage,
      role: job.role,
      company: job.company,
      deadline: day(job.deadline),
      appliedOn,
      followUpOn: day(job.followUp ?? (job.applied === undefined ? undefined : job.applied + 7)),
      replyBy: day(job.replyBy),
      closedOn: day(job.closed),
      closeReason: job.reason ?? null,
      notNowSince: day(job.notNow),
      notNowWhy: job.notNow === undefined ? null : ((job.why ?? "person") as "person" | "quiet"),
      offerTerms: job.offerTerms ?? null,
      offerStartsOn:
        typeof job.startsOn === "string" ? (job.startsOn as LocalDate) : day(job.startsOn),
      note: job.note ?? "",
      steps: job.steps
        ? job.steps.map(drawnStep)
        : seededSteps(job.stage as StageId, appliedOn !== null),
      rounds: (job.rounds ?? []).map((r) => ({
        round: r.round,
        startsAt: at(r.on, r.at),
        endsAt: r.until ? at(r.on, r.until) : null,
        place: r.place ?? null,
        with: r.with ?? null,
      })),
      createdAt: at(job.saved),
      stageEnteredAt: at(job.entered ?? activity),
      lastActivityAt: at(activity),
      cv: job.cv ?? null,
    }
  })
}

const drawnStep = (step: FixtureStep): ResolvedStep => ({
  template: step.template ?? null,
  label: step.template ? null : (step.label ?? ""),
  done: step.done ?? false,
  seededFor:
    STAGES.find((s) => (s.seed as readonly string[]).includes(step.template ?? ""))?.id ?? null,
})

/** The steps a job gets from Maybe? and the stage it stands in, as if it moved there. */
function seededSteps(stage: StageId, applied: boolean): ResolvedStep[] {
  const stages = stage === DEFAULT_STAGE ? [stage] : [DEFAULT_STAGE, stage]
  return stages.flatMap((id) =>
    stageSpec(id).seed.map((template) => ({
      template,
      label: null,
      done: applied && template === "send_application",
      seededFor: id,
    })),
  )
}

/** Sunday 29 November 2026, 09:30 in Ho Chi Minh City: the day the W5 boards were drawn. */
export const BOARD_DAY: Clock = clockAt("2026-11-29T02:30:00.000Z" as Instant, DEFAULT_ZONE)

/** A fixture's jobs as the board read returns them, for the domain tests. */
export function fixtureCards(fixture: ApplyFixture, clock: Clock = BOARD_DAY): BoardCard[] {
  return resolveJobs(fixture, clock.now).map((job) => ({
    id: uuidV5(`job:${job.number}`) as BoardCard["id"],
    version: 1,
    number: job.number,
    stage: job.stage as StageId,
    role: job.role,
    company: job.company,
    deadline: job.deadline,
    appliedOn: job.appliedOn,
    followUpOn: job.followUpOn,
    replyBy: job.replyBy,
    closedOn: job.closedOn,
    closeReason: job.closeReason as CloseReason | null,
    notNowSince: job.notNowSince,
    createdAt: job.createdAt,
    stageEnteredAt: job.stageEnteredAt,
    lastActivityAt: job.lastActivityAt,
    cvPaperId: job.cv ? uuidV5(`paper:${job.cv}`) : null,
    rounds: job.rounds.map((r) => ({ round: r.round, startsAt: r.startsAt })),
    cv: job.cv ? { title: job.cv } : null,
  }))
}
