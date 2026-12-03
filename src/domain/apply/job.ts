import { z } from "zod"
import { type AggregateRow, defineAggregate } from "../change/index.ts"
import type { Instant, LocalDate } from "../time.ts"
import type { JobActivity } from "./activity.ts"
import type { CloseReason, NotNowWhy, StageId, StepTemplate } from "./stages.ts"

export const JobId = z.uuid().brand<"JobId">()
export type JobId = z.infer<typeof JobId>

/** A seeded step stores its template key so it can be translated; a typed one stores its text. */
export type Step = {
  readonly id: string
  readonly position: number
  readonly template: StepTemplate | null
  readonly label: string | null
  readonly done: boolean
  readonly seededFor: StageId | null
}

export type InterviewRound = {
  readonly id: string
  readonly round: number
  readonly startsAt: Instant | null
  readonly endsAt: Instant | null
  readonly place: string | null
  readonly with: string | null
}

/**
 * A job and its stage facts. Facts for other stages stay when a job moves back, so a later
 * return finds them. CHECK constraints in `jobs` tie the current stage to its facts.
 */
export type Job = AggregateRow & {
  readonly number: number
  readonly stage: StageId
  readonly role: string
  readonly company: string
  readonly deadline: LocalDate | null
  readonly url: string | null
  readonly cvPaperId: string | null
  readonly appliedOn: LocalDate | null
  readonly sentPaperId: string | null
  /** The frozen copy of the sent CV, taken when the job was marked as applied. */
  readonly sentSnapshotId: string | null
  readonly followUpOn: LocalDate | null
  readonly replyBy: LocalDate | null
  /** The offer as the person wrote it, such as "6 months · 8 million VND a month". */
  readonly offerTerms: string | null
  readonly offerStartsOn: LocalDate | null
  readonly closedOn: LocalDate | null
  readonly closeReason: CloseReason | null
  readonly notNowSince: LocalDate | null
  readonly notNowWhy: NotNowWhy | null
  readonly note: string
  readonly steps: readonly Step[]
  readonly interviews: readonly InterviewRound[]
  readonly stageEnteredAt: Instant
  /** Bumped by the person's and the Coach's writes, never by the quiet sweep. */
  readonly lastActivityAt: Instant
  readonly createdAt: Instant
}

export const jobAggregate = defineAggregate<Job>({
  name: "job",
  keyed: ["steps", "interviews"],
  // The server assigns `number` when it inserts a job, so a created row's receipt holds a placeholder.
  volatile: ["lastActivityAt", "number"],
})

/** The linked CV as the board shows it: a live Paper, or one that was deleted. */
export type CardCv = { readonly title: string } | { readonly deleted: true }

/** What the board draws for one job. */
export type BoardCard = Pick<
  Job,
  | "id"
  | "version"
  | "number"
  | "stage"
  | "role"
  | "company"
  | "deadline"
  | "cvPaperId"
  | "appliedOn"
  | "followUpOn"
  | "replyBy"
  | "closedOn"
  | "closeReason"
  | "notNowSince"
  | "createdAt"
  | "stageEnteredAt"
  | "lastActivityAt"
> & {
  readonly rounds: readonly Pick<InterviewRound, "round" | "startsAt">[]
  readonly cv: CardCv | null
}

/** A sweep move the person has not seen yet, for the W5.19 banner. */
export type QuietMove = { readonly receiptId: string; readonly jobId: string }

export type Board = {
  readonly version: number
  readonly zone: string
  readonly cards: readonly BoardCard[]
  readonly quietMoves: readonly QuietMove[]
}

/** The job page's CV row: a live linked Paper, or one that was deleted. */
export type DetailCv =
  | { readonly id: string; readonly title: string; readonly updatedAt: Instant }
  | { readonly deleted: true }

/** What `job.read` returns for the job page (W5.4, W5.12, W5.17). */
export type JobDetail = {
  readonly job: Job
  readonly cv: DetailCv | null
  /** The CV the person applied with, by the title its Paper has now. */
  readonly sent: { readonly paperId: string; readonly title: string } | null
  readonly activity: readonly JobActivity[]
}

/** A CV the W5.15 menu can link. */
export type CvChoice = { readonly id: string; readonly title: string; readonly updatedAt: Instant }
