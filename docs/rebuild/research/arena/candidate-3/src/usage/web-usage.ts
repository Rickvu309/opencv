/**
 * CALLER'S VIEW, browser. Compiled by tsconfig.web.json, which includes only kernel/ and
 * src/<context>/shared.ts. If shared.ts ever imports server code this file stops compiling.
 */
import { acceptSnapshot, reduceMove, STAGES, type BoardSnapshot, type ClientBoard, type JobCard } from "../apply/shared"
import { CoachOp, holdReducer, type HoldState } from "../paper/shared"
import { quotaOf, type RunEnvelope } from "../coach/shared"
import { SITE_PATHS, APP_PREFIXES, parseNext } from "../site/shared"
import type { Clock } from "../kernel/time"

export function onRefetch(local: ClientBoard, snap: BoardSnapshot): ClientBoard {
  const verdict = acceptSnapshot(local, snap)
  return verdict.kind === "apply" ? verdict.next : local
}

export function optimisticMove(card: JobCard, clock: Clock): JobCard {
  return reduceMove(card, { to: "closed", reason: null }, clock.today())
}

export function columns() {
  return STAGES.map((s) => s.label)
}

export function remoteStep(hold: HoldState, step: unknown, now: number) {
  return holdReducer(hold, { t: "remote", step, now })
}

export function parseOp(raw: unknown) {
  return CoachOp.parse(raw)
}

export function onEvent(e: RunEnvelope) {
  return e.event.t === "usage" ? quotaOf : null
}

export const routes = { SITE_PATHS, APP_PREFIXES, next: parseNext("/apply?x=1") }
