import type { BoardCard } from "../../domain/apply/job.ts"
import {
  QUIET_MOVE_DAYS,
  STAGE,
  type CloseReason,
  type StageId,
} from "../../domain/apply/stages.ts"
import type { CardEvent, Stamp } from "../../domain/apply/stamps.ts"
import {
  type Clock,
  type Instant,
  type LocalDate,
  dateParts,
  daysBetween,
  localDateOf,
  wallTimeOf,
} from "../../domain/time.ts"
import type { StampTone } from "../ui/stamp.tsx"

// English copy for the Apply board. The Record types make the compiler ask for a label
// whenever a stage or a reason is added; OC-17 moves these into Lingui catalogs.

export const STAGE_LABELS: Record<StageId, string> = {
  not_now: "Not now",
  maybe: "Maybe?",
  applied: "Applied",
  interview: "Interview",
  offer: "Offer",
  closed: "Closed",
}

export const CLOSE_REASON_LABELS: Record<CloseReason, string> = {
  missed_deadline: "Missed the deadline",
  not_selected: "Not selected",
  withdrew: "I withdrew",
}

/** A note under an expanded column's header. */
export const COLUMN_NOTES: Partial<Record<StageId, string>> = {
  not_now: `Jobs move here after ${QUIET_MOVE_DAYS} quiet days`,
}

export const EMPTY_HINT = "New jobs land here. Apply, or move to Not now."

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

/** "Dec 6", with the year when it is not this year's. */
export function monthDay(date: LocalDate, today: LocalDate): string {
  const d = dateParts(date)
  const text = `${MONTHS[d.month - 1]} ${d.day}`
  return d.year === dateParts(today).year ? text : `${text}, ${d.year}`
}

/** "Sun, Dec 6". */
export function weekdayDate(date: LocalDate, today: LocalDate): string {
  return `${WEEKDAYS[dateParts(date).weekday - 1]}, ${monthDay(date, today)}`
}

/** "today", "yesterday", "9 days ago" for the last two weeks, then "Sep 2". */
export function relativeDay(date: LocalDate, today: LocalDate): string {
  const days = daysBetween(date, today)
  if (days === 0) return "today"
  if (days === 1) return "yesterday"
  if (days > 1 && days < 14) return `${days} days ago`
  return monthDay(date, today)
}

const dayOf = (instant: Instant, clock: Clock) => localDateOf(instant, clock.zone)

/** "today" or "yesterday", then the date, as the boards write a stage's day. */
const recentDay = (date: LocalDate, today: LocalDate) =>
  daysBetween(date, today) < 2 ? relativeDay(date, today) : monthDay(date, today)

/** The left half of a card's meta line: when the job reached the fact its stage is about. */
export function stageFact(card: BoardCard, clock: Clock): string {
  switch (card.stage) {
    case STAGE.applied:
    case STAGE.interview:
      if (card.appliedOn) return `Applied ${recentDay(card.appliedOn, clock.today)}`
      break
    case STAGE.offer:
      return `Offer ${monthDay(dayOf(card.stageEnteredAt, clock), clock.today)}`
    case STAGE.closed:
      if (card.closedOn) return `Closed ${recentDay(card.closedOn, clock.today)}`
      break
    default:
      break
  }
  return `Saved ${relativeDay(dayOf(card.createdAt, clock), clock.today)}`
}

/** The right half: the last activity, or the close reason on a closed job. */
export function activityFact(card: BoardCard, clock: Clock): string {
  if (card.stage === STAGE.closed && card.closeReason) return CLOSE_REASON_LABELS[card.closeReason]
  return capitalize(relativeDay(dayOf(card.lastActivityAt, clock), clock.today))
}

export type StampCopy = {
  readonly tone: StampTone
  readonly label: string
  readonly value?: number
  readonly unit?: string
}

const days = (n: number) => (n === 1 ? "day" : "days")

export function stampCopy(stamp: Stamp): StampCopy {
  switch (stamp.kind) {
    case "closes_in":
      return stamp.days === 0
        ? { tone: "urgent", label: "Closes", unit: "today" }
        : { tone: "urgent", label: "Closes in", value: stamp.days, unit: days(stamp.days) }
    case "deadline_passed":
      return { tone: "quiet", label: "Deadline", unit: "passed" }
    case "quiet_for":
      return { tone: "quiet", label: "Quiet for", value: stamp.days, unit: days(stamp.days) }
    case "interview_in":
      return { tone: "urgent", label: "Interview", value: stamp.days, unit: days(stamp.days) }
    case "reply_in":
      return { tone: "urgent", label: "Reply in", value: stamp.days, unit: days(stamp.days) }
    case "offer_badge":
      return { tone: "filled", label: "Offer" }
    case "closed_badge":
      return { tone: "outlined", label: "Closed" }
  }
}

export type EventCopy = { readonly text: string; readonly tone: "urgent" | "quiet" | "plain" }

export function eventCopy(event: CardEvent, clock: Clock): EventCopy {
  switch (event.kind) {
    case "follow_up_today":
      return { text: "Follow up today", tone: "urgent" }
    case "moves_to_not_now":
      return {
        text:
          event.days === 0
            ? "Moves to Not now today"
            : `Moves to Not now in ${event.days} ${days(event.days)}`,
        tone: "quiet",
      }
    case "next_round": {
      const date = dayOf(event.startsAt, clock)
      if (event.round > 1)
        return { text: `Round ${event.round}, ${monthDay(date, clock.today)}`, tone: "plain" }
      const weekday = WEEKDAYS[dateParts(date).weekday - 1]
      return {
        text: `Interview ${weekday}, ${wallTimeOf(event.startsAt, clock.zone)}`,
        tone: "plain",
      }
    }
    case "reply_by":
      return {
        text: `Reply by ${weekdayDate(event.date, clock.today)}`,
        tone: event.urgent ? "urgent" : "plain",
      }
  }
}

export function quietMovesTitle(count: number): string {
  return count === 1 ? "1 quiet job moved to Not now" : `${count} quiet jobs moved to Not now`
}

export const QUIET_MOVES_DETAIL = `No activity for ${QUIET_MOVE_DAYS} days.`

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** W5.1, W5.2, W5.10 and W5.11. */
export const ADD_JOB = {
  open: "Add a job",
  title: "Add a job",
  link: "Job link",
  paste: "Paste",
  clearLink: "Clear the link",
  pasteText: "Paste the job text",
  textPlaceholder: "Paste the whole job post here",
  reading: "Reading the job post…",
  needsText: "This link can't be read here. Paste the job text and the fields fill in.",
  role: "Role",
  rolePlaceholder: "Marketing intern",
  company: "Company",
  companyPlaceholder: "Lumière",
  deadline: "Deadline",
  roleMissing: "Add the role to save this job.",
  deadlineBad: "Write the deadline as DD/MM/YYYY.",
  duplicate: "This job is already on your board",
  failed: "Couldn't add this job. Try again.",
  cancel: "Cancel",
  submit: "Add job",
} as const
