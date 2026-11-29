/** The Job aggregate and its card projection. Pure data. Stage facts survive backward moves (hidden, not deleted). */
import type { JobId, PaperId } from "../core/ids";
import type { Instant, LocalDate } from "../core/time";
import type { ClosedReason, StageId } from "./stages";

export interface Step { readonly id: string; readonly label: string; readonly done: boolean; readonly seededFor: StageId | null }
export interface InterviewRound {
  readonly id: string; readonly round: number;
  readonly startsAt: Instant | null; readonly endsAt: Instant | null;
  readonly place: string | null; readonly with: string | null;
}
export interface SentPaper { readonly paperId: PaperId; readonly snapshotId: string; readonly title: string; readonly sentOn: LocalDate }

export interface Job {
  readonly id: JobId;
  readonly number: number;
  /** Row version for `expect` guards on Coach proposals. NOT a recorded effect (volatile). */
  readonly version: number;
  readonly stage: StageId;
  readonly stageEnteredAt: Instant;
  readonly role: string;
  readonly company: string;
  readonly deadline: LocalDate | null;
  readonly source: { readonly url: string | null; readonly canonicalKey: string | null };
  readonly postText: string | null;
  readonly cvPaperId: PaperId | null;
  readonly application: { readonly appliedOn: LocalDate; readonly sent: SentPaper | null; /** the plan never defines this; D-11 */ readonly followUpOn: LocalDate } | null;
  readonly interviews: readonly InterviewRound[];
  readonly offer: { readonly replyBy: LocalDate | null; readonly terms: string | null; readonly startsOn: LocalDate | null } | null;
  readonly closure: { readonly closedOn: LocalDate; readonly reason: ClosedReason | null } | null;
  readonly notNow: { readonly since: LocalDate; readonly why: "person" | "quiet" } | null;
  readonly steps: readonly Step[];
  readonly note: string;
  /** Volatile. Bumped by person and Coach writes, NOT by the system sweep. */
  readonly lastActivityAt: Instant;
  readonly createdAt: Instant;
}

/**
 * What the board renders. Includes the CV title and state, which come from the Paper context.
 * Therefore paper.rename, paper.delete and job.linkCv declare bumps:["board"]: the card changed
 * even though no `jobs` row did (plan gap D-07).
 */
export interface JobCard {
  readonly id: JobId; readonly number: number; readonly version: number;
  readonly stage: StageId; readonly role: string; readonly company: string;
  readonly deadline: LocalDate | null;
  readonly cv: { readonly state: "none" } | { readonly state: "linked"; readonly paperId: PaperId; readonly title: string } | { readonly state: "deleted" };
  readonly nextDated: LocalDate | null;
  readonly lastActivityAt: Instant;
}

export interface BoardSnapshot { readonly boardVersion: number; readonly jobs: readonly JobCard[] }
