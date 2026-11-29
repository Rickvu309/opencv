import { z } from "zod";
import { defineAggregate } from "../change/index.ts";
import { JobId, PaperId, type JobNumber, type SnapshotId, type StepRowId } from "../ids.ts";
import { type Clock, type Instant, LocalDate } from "../time.ts";
import { CLOSED_REASONS, type ClosedReason, type Stage, type StepTemplateKey } from "./stages.ts";

/**
 * Stage entry as the person or the Coach states it. `to` picks the variant; each variant
 * carries exactly what entering that stage requires.
 *
 * - Not now carries no `why`: the reducer derives "quiet" from the system actor.
 * - Applied carries `application: "keep"` when the job already has one (a backward move from
 *   Interview), so W5.18 only appears on a first application.
 */
export const StageEntry = z.discriminatedUnion("to", [
  z.object({ to: z.literal("not_now") }),
  z.object({ to: z.literal("maybe") }),
  z.object({
    to: z.literal("applied"),
    application: z.union([
      z.literal("keep"),
      z.object({ appliedOn: LocalDate, sentPaperId: PaperId.nullable() }),
    ]),
  }),
  z.object({ to: z.literal("interview") }),
  z.object({ to: z.literal("offer") }),
  z.object({ to: z.literal("closed"), reason: z.enum(CLOSED_REASONS).nullable() }),
]);
export type StageEntry = z.infer<typeof StageEntry>;

/** The frozen copy of the CV that was sent. The title is read from the snapshot row, never copied here. */
export type SentPaper = { readonly paperId: PaperId; readonly snapshotId: SnapshotId; readonly sentOn: LocalDate };
export type Step = {
  readonly id: StepRowId;
  /** Seeded steps keep the template key and render the translated label until edited. */
  readonly template: StepTemplateKey | null;
  readonly label: string | null;
  readonly done: boolean;
  readonly seededFor: Stage | null;
};
export type InterviewRound = {
  readonly id: StepRowId;
  readonly round: number;
  readonly startsAt: Instant | null;
  readonly endsAt: Instant | null;
  readonly place: string | null;
  readonly with: string | null;
};

/**
 * The Job aggregate: one row in `jobs` plus its `job_steps` and `job_interviews` children,
 * loaded and saved together by server/apply's repository. Stage facts are kept across backward
 * moves; DB CHECK constraints refuse a stage without its required fact.
 */
export type Job = {
  readonly id: JobId;
  readonly version: number;
  readonly deletedAt: Instant | null;
  /** "pending" only in the browser's optimistic copy of a just-added job. */
  readonly number: JobNumber | "pending";
  readonly stage: Stage;
  readonly stageEnteredAt: Instant;
  readonly role: string;
  readonly company: string;
  readonly deadline: LocalDate | null;
  readonly source: { readonly url: string | null; readonly canonicalKey: string | null; readonly host: string | null };
  readonly postText: string | null;
  readonly cvPaperId: PaperId | null;
  readonly application: { readonly appliedOn: LocalDate; readonly sent: SentPaper | null } | null;
  readonly interviews: readonly InterviewRound[];
  readonly offer: { readonly replyBy: LocalDate | null; readonly terms: string | null; readonly startsOn: LocalDate | null } | null;
  readonly closure: { readonly closedOn: LocalDate; readonly reason: ClosedReason | null } | null;
  readonly notNow: { readonly since: LocalDate; readonly why: "person" | "quiet" } | null;
  readonly steps: readonly Step[];
  readonly note: string;
  /** Bumped by person and Coach writes, not by the system sweep. Bookkeeping: not in receipts. */
  readonly lastActivityAt: Instant;
  readonly createdAt: Instant;
};

export const jobAggregate = defineAggregate<Job>({
  name: "job",
  keyed: ["steps", "interviews"],
  bookkeeping: ["version", "lastActivityAt"],
  retire(row: Job, clock: Clock): Job {
    return { ...row, deletedAt: clock.now };
  },
  equal(a: Job, b: Job): boolean {
    void a;
    void b;
    throw new Error("not implemented");
  },
});

/**
 * The card projection the board reads. Derived from Job plus the linked Paper's state, so a
 * deleted Paper shows "CV deleted" (W5.20) without the Paper path writing to jobs.
 */
export type JobCard = {
  readonly id: JobId;
  readonly number: JobNumber | "pending";
  readonly version: number;
  readonly stage: Stage;
  readonly role: string;
  readonly company: string;
  readonly host: string | null;
  readonly deadline: LocalDate | null;
  readonly cv: { readonly state: "none" } | { readonly state: "linked"; readonly paperId: PaperId; readonly title: string } | { readonly state: "deleted" };
  readonly nextInterviewAt: Instant | null;
  readonly replyBy: LocalDate | null;
  readonly closedReason: ClosedReason | null;
  readonly lastActivityAt: Instant;
  readonly stepsDone: number;
  readonly stepsTotal: number;
};

export const JobDraft = z.object({
  role: z.string(),
  company: z.string(),
  deadline: LocalDate.nullable(),
  url: z.string().nullable(),
  postText: z.string().nullable(),
});
export type JobDraft = z.infer<typeof JobDraft>;
export { JobId };
