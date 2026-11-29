/**
 * Browser-safe entry for Apply. The web app may import ONLY this file from src/apply/.
 * tsconfig.web.json compiles it alone (plus kernel/), so a server import here fails the build.
 */
import type { Clock } from "../kernel/time"
import type { LocalDate } from "../kernel/ids"
import type { BoardSnapshot, BoardVersion, JobCard, Stamp } from "./model"
import type { StageEntry, StageId } from "./stages"

export * from "./stages"
export * from "./model"
export * from "./contracts"

/** Same function the server runs inside the transaction. Optimistic update == committed result. */
export function reduceMove(card: JobCard, entry: StageEntry, today: LocalDate): JobCard {
  throw new Error("not implemented")
  // TODO: not_now -> notNow={since: today, why}; applied -> application={appliedOn, sentTitle: null (server fills title)};
  //       closed -> closure={closedOn: today, reason}; every move keeps other facts (backward moves keep terms).
}

/**
 * "Needs you next" order inside one column. No stored position anywhere.
 * 1) earliest nextDated, 2) lastActivityAt desc, 3) number desc. Not now / Closed: since/closedOn desc.
 */
export function orderColumn(stage: StageId, cards: readonly JobCard[], clock: Clock): readonly JobCard[] {
  throw new Error("not implemented")
}

/** Precedence when both apply: closes_in (<=7d to deadline) beats quiet_for (>=7d quiet). */
export function stampOf(card: JobCard, clock: Clock): Stamp {
  throw new Error("not implemented")
}

export interface ClientBoard {
  /** Highest boardVersion any command response or snapshot has confirmed. */
  readonly ackedVersion: BoardVersion
  /** Commands in the `board` mutation scope that have not been answered. */
  readonly pending: number
  readonly cards: readonly JobCard[]
}

export type SnapshotVerdict =
  | { readonly kind: "apply"; readonly next: ClientBoard }
  | { readonly kind: "drop"; readonly refetchAfterDrain: boolean }

/**
 * THE snap-back rule, one comparison: apply a snapshot only if its version >= ackedVersion and
 * nothing is pending. Otherwise drop it and refetch after the queue drains.
 * Invariant: a card is never rendered in a stage the server has not confirmed.
 */
export function acceptSnapshot(local: ClientBoard, snap: BoardSnapshot): SnapshotVerdict {
  throw new Error("not implemented")
}
