/** Column order and stamps. Pure, shared by server (board.read) and browser. No stored position in v1. */
import { daysBetween, type LocalDate } from "../core/time";
import type { Job, JobCard } from "./job";
import type { StageId } from "./stages";

export const CLOSES_IN_MAX_DAYS = 7;
export const QUIET_FOR_MIN_DAYS = 7;
export const SWEEP_AFTER_QUIET_DAYS = 30;

/** The earliest dated thing that needs the person next, per stage. */
export function nextDated(job: Pick<Job, "stage" | "deadline" | "application" | "interviews" | "offer" | "notNow" | "closure">): LocalDate | null {
  switch (job.stage) {
    case "maybe": return job.deadline;
    case "applied": return job.application?.followUpOn ?? null;
    case "interview": return null; // TODO: min over rounds' localDateOf(startsAt, zone) >= today; needs zone, so card projection computes it server-side
    case "offer": return job.offer?.replyBy ?? null;
    case "not_now": return null;
    case "closed": return null;
  }
}

/**
 * Sort: earliest nextDated first (nulls last), then lastActivityAt desc, then number desc.
 * not_now / closed sort by their own since/closedOn desc; the card carries that in `nextDated` negated by the projection (TODO).
 * Total order, so the result never depends on input order.
 */
export function orderColumn(cards: readonly JobCard[]): readonly JobCard[] {
  return [...cards].sort((a, b) => {
    if (a.nextDated !== b.nextDated) {
      if (a.nextDated === null) return 1;
      if (b.nextDated === null) return -1;
      return a.nextDated < b.nextDated ? -1 : 1; // ISO dates sort lexicographically
    }
    if (a.lastActivityAt !== b.lastActivityAt) return a.lastActivityAt < b.lastActivityAt ? 1 : -1;
    return b.number - a.number;
  });
}

export type Stamp =
  | { readonly kind: "closes_in"; readonly days: number }            // 0 renders "Closes today"
  | { readonly kind: "deadline_passed" }
  | { readonly kind: "follow_up"; readonly days: number }            // <= 0: "Follow up today"
  | { readonly kind: "quiet_for"; readonly days: number }
  | { readonly kind: "interview_in"; readonly days: number }
  | { readonly kind: "reply_in"; readonly days: number }
  | { readonly kind: "closed" }
  | { readonly kind: "offer" };

export function stampOf(job: Job, today: LocalDate): Stamp | null {
  const stage: StageId = job.stage;
  if (stage === "closed") return { kind: "closed" };
  if (stage === "maybe" && job.deadline) {
    const d = daysBetween(today, job.deadline);
    if (d < 0) return { kind: "deadline_passed" };
    if (d <= CLOSES_IN_MAX_DAYS) return { kind: "closes_in", days: d };
  }
  // TODO: quiet_for from daysBetween(localDateOf(lastActivityAt, zone), today) >= QUIET_FOR_MIN_DAYS (needs zone: pass Zone in)
  return null;
}
