import { type Clock, type Instant, type LocalDate, daysBetween, localDateOf } from "../time.ts"
import type { BoardCard } from "./job.ts"
import { nextRound } from "./order.ts"
import {
  CLOSES_IN_DAYS,
  MOVE_WARNING_DAYS,
  QUIET_MOVE_DAYS,
  QUIET_STAMP_DAYS,
  STAGE,
  stageSpec,
} from "./stages.ts"

/** The round badge on a card. Copy and tone live in `web/i18n`. */
export type Stamp =
  | { readonly kind: "closes_in"; readonly days: number }
  | { readonly kind: "deadline_passed" }
  | { readonly kind: "quiet_for"; readonly days: number }
  | { readonly kind: "interview_in"; readonly days: number }
  | { readonly kind: "reply_in"; readonly days: number }
  | { readonly kind: "offer_badge" }
  | { readonly kind: "closed_badge" }

/** The one line under a card's meta that says what comes next. */
export type CardEvent =
  | { readonly kind: "follow_up_today" }
  | { readonly kind: "moves_to_not_now"; readonly days: number }
  | { readonly kind: "next_round"; readonly round: number; readonly startsAt: Instant }
  | { readonly kind: "reply_by"; readonly date: LocalDate; readonly urgent: boolean }

export function quietDays(card: BoardCard, clock: Clock): number {
  return daysBetween(localDateOf(card.lastActivityAt, clock.zone), clock.today)
}

/** The stamp a card wears on the board (W5.3, W5.7, W5.13, W5.16). */
export function boardStamp(card: BoardCard, clock: Clock): Stamp | null {
  if (card.stage === STAGE.offer) return { kind: "offer_badge" }
  if (card.stage === STAGE.closed) return { kind: "closed_badge" }
  if (card.stage === STAGE.maybe && card.deadline) {
    const days = daysBetween(clock.today, card.deadline)
    if (days < 0) return { kind: "deadline_passed" }
    if (days <= CLOSES_IN_DAYS) return { kind: "closes_in", days }
  }
  if (stageSpec(card.stage).quietTracked) {
    // From day 21 the "Moves to Not now" line says it instead (W5.7).
    const days = quietDays(card, clock)
    if (days >= QUIET_STAMP_DAYS && days < MOVE_WARNING_DAYS) return { kind: "quiet_for", days }
  }
  return null
}

/** The job page's stamp counts down to the next round or the reply date (W5.12, W5.17). */
export function detailStamp(card: BoardCard, clock: Clock): Stamp | null {
  if (card.stage === STAGE.interview) {
    const startsAt = nextRound(card, clock.now)?.startsAt
    if (startsAt) {
      return {
        kind: "interview_in",
        days: daysBetween(clock.today, localDateOf(startsAt, clock.zone)),
      }
    }
  }
  if (card.stage === STAGE.offer && card.replyBy) {
    const days = daysBetween(clock.today, card.replyBy)
    if (days >= 0) return { kind: "reply_in", days }
  }
  return boardStamp(card, clock)
}

export function cardEvent(card: BoardCard, clock: Clock): CardEvent | null {
  if (card.stage === STAGE.applied && card.followUpOn && card.followUpOn <= clock.today) {
    return { kind: "follow_up_today" }
  }
  if (stageSpec(card.stage).quietTracked) {
    const quiet = quietDays(card, clock)
    return quiet >= MOVE_WARNING_DAYS
      ? { kind: "moves_to_not_now", days: Math.max(0, QUIET_MOVE_DAYS - quiet) }
      : null
  }
  switch (card.stage) {
    case STAGE.interview: {
      const next = nextRound(card, clock.now)
      return next?.startsAt
        ? { kind: "next_round", round: next.round, startsAt: next.startsAt }
        : null
    }
    case STAGE.offer:
      return card.replyBy
        ? {
            kind: "reply_by",
            date: card.replyBy,
            urgent: daysBetween(clock.today, card.replyBy) <= CLOSES_IN_DAYS,
          }
        : null
    default:
      return null
  }
}
