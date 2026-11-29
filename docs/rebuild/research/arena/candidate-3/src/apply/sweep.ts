import type { Clock } from "../kernel/time"
import type { CommandId, JobId } from "../kernel/ids"
import type { JobCard } from "./model"

export interface SweepMove {
  readonly jobId: JobId
  readonly commandId: CommandId
  readonly quietDays: number
}

/**
 * Pure planning half of the quiet sweep. Which stages sweep comes from STAGES[].quiet.
 * Idempotent by construction: eligibility reads current state, and the commandId derives from
 * (jobId, job.version), so two replicas sweeping the same state write once (second is a replay).
 */
export function planSweep(cards: readonly JobCard[], clock: Clock): readonly SweepMove[] {
  throw new Error("not implemented")
  // TODO: quietDays = daysBetween(localDateOf(lastActivityAt, zone), today)
  //       keep cards whose stage has quiet:true and quietDays >= QUIET_AFTER_DAYS
  //       commandId = sweepCommandId(id, version)
  //       lastActivityAt is NOT bumped by the sweep itself (else a swept job would look fresh)
}
