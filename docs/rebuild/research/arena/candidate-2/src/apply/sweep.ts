import type { CommandId, UserId } from "../core/ids";
import { CommandId as mkCommandId } from "../core/ids";
import { daysBetween, type LocalDate } from "../core/time";
import type { Job } from "./job";
import { QUIET_STAGES } from "./stages";
import { SWEEP_AFTER_QUIET_DAYS } from "./order";

/** Deterministic: two replicas computing the same sweep collide on the idempotency table instead of double-moving. */
export function sweepCommandId(user: UserId, today: LocalDate): CommandId {
  return mkCommandId.parse(`sweep:${user}:${today}`);
}

/**
 * Pure and idempotent: reads current state only ("quiet stage and quiet >= 30 days"), so planning twice changes nothing.
 * `localLastActivity` is localDateOf(lastActivityAt, zone) precomputed by the caller (needs the zone).
 */
export function planSweep(
  jobs: readonly (Job & { readonly localLastActivity?: LocalDate })[],
  today: LocalDate,
): readonly Job[] {
  return jobs.filter(
    (j) => QUIET_STAGES.includes(j.stage) && j.localLastActivity !== undefined && daysBetween(j.localLastActivity, today) >= SWEEP_AFTER_QUIET_DAYS,
  );
}
