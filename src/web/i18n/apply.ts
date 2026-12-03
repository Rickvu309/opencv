import { plural, t } from "@lingui/core/macro"
import type { JobActivity } from "../../domain/apply/activity.ts"
import type { BoardCard, Job, Step } from "../../domain/apply/job.ts"
import {
  QUIET_MOVE_DAYS,
  QUIET_STAMP_DAYS,
  STAGE,
  type CloseReason,
  type StageId,
  type StepTemplate,
} from "../../domain/apply/stages.ts"
import type { CardEvent, Stamp } from "../../domain/apply/stamps.ts"
import {
  type Clock,
  type Instant,
  compareInstants,
  type LocalDate,
  dateParts,
  daysBetween,
  localDateOf,
  wallTimeOf,
} from "../../domain/time.ts"
import type { StampTone } from "../ui/stamp.tsx"
import { monthName, shortDate, weekdayName } from "./format.ts"

// English copy for the Apply board. The Record types make the compiler ask for a label
// whenever a stage or a reason is added; OC-17 moves these into Lingui catalogs.

export const STAGE_LABELS: Record<StageId, string> = {
  not_now: t`Not now`,
  maybe: t`Maybe?`,
  applied: t`Applied`,
  interview: t`Interview`,
  offer: t`Offer`,
  closed: t`Closed`,
}

export const CLOSE_REASON_LABELS: Record<CloseReason, string> = {
  missed_deadline: t`Missed the deadline`,
  not_selected: t`Not selected`,
  withdrew: t`I withdrew`,
}

/** A note under an expanded column's header. */
export const COLUMN_NOTES: Partial<Record<StageId, string>> = {
  not_now: t`Jobs move here after ${QUIET_MOVE_DAYS} quiet days`,
}

export const EMPTY_HINT = t`New jobs land here. Apply, or move to Not now.`

/** "Dec 6", with the year when the date is more than half a year from today. */
export function monthDay(date: LocalDate, today: LocalDate): string {
  return shortDate(dateParts(date), Math.abs(daysBetween(today, date)) > 182)
}

/** "Sun, Dec 6". */
export function weekdayDate(date: LocalDate, today: LocalDate): string {
  return `${weekdayName(dateParts(date).weekday)}, ${monthDay(date, today)}`
}

/** "today", "yesterday", "9 days ago" for the last two weeks, then "Sep 2". */
export function relativeDay(date: LocalDate, today: LocalDate): string {
  const days = daysBetween(date, today)
  if (days === 0) return t`today`
  if (days === 1) return t`yesterday`
  if (days > 1 && days < 14) return t`${days} days ago`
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
      if (card.appliedOn) return t`Applied ${recentDay(card.appliedOn, clock.today)}`
      break
    case STAGE.offer:
      return t`Offer ${monthDay(dayOf(card.stageEnteredAt, clock), clock.today)}`
    case STAGE.closed:
      if (card.closedOn) return t`Closed ${recentDay(card.closedOn, clock.today)}`
      break
    default:
      break
  }
  return t`Saved ${relativeDay(dayOf(card.createdAt, clock), clock.today)}`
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

const days = (n: number) => plural(n, { one: "day", other: "days" })

export function stampCopy(stamp: Stamp): StampCopy {
  switch (stamp.kind) {
    case "closes_in":
      return stamp.days === 0
        ? { tone: "urgent", label: t`Closes`, unit: t`today` }
        : { tone: "urgent", label: t`Closes in`, value: stamp.days, unit: days(stamp.days) }
    case "deadline_passed":
      return { tone: "quiet", label: t`Deadline`, unit: t`passed` }
    case "quiet_for":
      return { tone: "quiet", label: t`Quiet for`, value: stamp.days, unit: days(stamp.days) }
    case "interview_in":
      return { tone: "urgent", label: t`Interview`, value: stamp.days, unit: days(stamp.days) }
    case "reply_in":
      return { tone: "urgent", label: t`Reply in`, value: stamp.days, unit: days(stamp.days) }
    case "offer_badge":
      return { tone: "filled", label: t`Offer` }
    case "closed_badge":
      return { tone: "outlined", label: t`Closed` }
  }
}

export type EventCopy = { readonly text: string; readonly tone: "urgent" | "quiet" | "plain" }

export function eventCopy(event: CardEvent, clock: Clock): EventCopy {
  switch (event.kind) {
    case "follow_up_today":
      return { text: t`Follow up today`, tone: "urgent" }
    case "moves_to_not_now":
      return {
        text:
          event.days === 0
            ? t`Moves to Not now today`
            : plural(event.days, {
                one: "Moves to Not now in # day",
                other: "Moves to Not now in # days",
              }),
        tone: "quiet",
      }
    case "next_round": {
      const date = dayOf(event.startsAt, clock)
      if (event.round > 1)
        return { text: t`Round ${event.round}, ${monthDay(date, clock.today)}`, tone: "plain" }
      const weekday = weekdayName(dateParts(date).weekday)
      return {
        text: t`Interview ${weekday}, ${wallTimeOf(event.startsAt, clock.zone)}`,
        tone: "plain",
      }
    }
    case "reply_by":
      return {
        text: t`Reply by ${weekdayDate(event.date, clock.today)}`,
        tone: event.urgent ? "urgent" : "plain",
      }
  }
}

export function quietMovesTitle(count: number): string {
  return plural(count, {
    one: "# quiet job moved to Not now",
    other: "# quiet jobs moved to Not now",
  })
}

export const QUIET_MOVES_DETAIL = t`No activity for ${QUIET_MOVE_DAYS} days.`

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** W5.1, W5.2, W5.10 and W5.11. */
export const ADD_JOB = {
  open: t`Add a job`,
  title: t`Add a job`,
  link: t`Job link`,
  paste: t`Paste`,
  clearLink: t`Clear the link`,
  pasteText: t`Paste the job text`,
  textPlaceholder: t`Paste the whole job post here`,
  tooFast: t`You've read a lot of job posts just now. Fill in the fields, or try again in a few minutes.`,
  reading: t`Reading the job post…`,
  needsText: t`This link can't be read here. Paste the job text and the fields fill in.`,
  role: t`Role`,
  rolePlaceholder: t`Marketing intern`,
  company: t`Company`,
  companyPlaceholder: t`Lumière`,
  deadline: t`Deadline`,
  roleMissing: t`Add the role to save this job.`,
  deadlineBad: t`Write the deadline as DD/MM/YYYY.`,
  duplicate: t`This job is already on your board`,
  failed: t`Couldn't add this job. Try again.`,
  cancel: t`Cancel`,
  submit: t`Add job`,
} as const

/** Seeded steps are stored as these keys, so OC-17 can translate them. */
export const STEP_LABELS: Record<StepTemplate, string> = {
  save_post: t`Save the job post`,
  tailor_cv: t`Tailor my CV`,
  send_application: t`Send the application`,
  follow_up: t`Follow up a week later`,
  research_company: t`Research the company`,
  practise_questions: t`Practise interview questions`,
  read_offer: t`Read the offer letter`,
  ask_start_date: t`Ask about the start date`,
  reply: t`Reply to the offer`,
}

/** A step as the person reads it. "Reply" names the reply-by date once the job has one. */
export function stepLabel(step: Step, job: Pick<Job, "replyBy">, today: LocalDate): string {
  if (!step.template) return step.label ?? ""
  if (step.template === "reply" && job.replyBy) return t`Reply by ${monthDay(job.replyBy, today)}`
  return STEP_LABELS[step.template]
}

export function activityLine(entry: JobActivity): string {
  return entry.kind === "saved" ? t`You saved this job` : t`Moved to ${STAGE_LABELS[entry.to]}`
}

/** "2h ago", "yesterday", "Oct 14": when a CV was last edited, for the W5.15 menu. */
export function editedAgo(at: Instant, clock: Clock): string {
  const minutes = Math.max(0, Math.round(-compareInstants(at, clock.now) / 60_000))
  if (minutes < 1) return t`Edited just now`
  if (minutes < 60) return t`Edited ${minutes}m ago`
  const day = dayOf(at, clock)
  if (day === clock.today) return t`Edited ${Math.floor(minutes / 60)}h ago`
  return t`Edited ${relativeDay(day, clock.today)}`
}

/** The time of an interview round: "10:00 to 10:45". */
export function roundTime(startsAt: Instant, endsAt: Instant | null, clock: Clock): string {
  const start = wallTimeOf(startsAt, clock.zone)
  return endsAt ? t`${start} to ${wallTimeOf(endsAt, clock.zone)}` : start
}

/** W5.4, W5.12, W5.15 and W5.17. */
export const JOB_PAGE = {
  steps: t`Steps`,
  addStep: t`Add a step`,
  stepPlaceholder: t`Write a step`,
  removeStep: t`Remove step`,
  notes: t`Notes`,
  notePlaceholder: t`Add a note`,
  activity: t`Activity`,
  moveTo: t`Move to`,
  close: t`Close`,
  openCv: t`Open CV`,
  addCv: t`Add a CV`,
  changeCv: t`Change CV`,
  cvDeleted: t`CV deleted`,
  linkedCv: t`Linked to this job`,
  yourCvs: t`Your CVs`,
  noCvs: t`No CVs yet. Make one in Paper.`,
  tailor: t`Tailor a copy with Coach`,
  prepWithCoach: t`Prep with Coach`,
  draftReply: t`Draft a reply`,
  prepMessage: (job: Pick<Job, "role" | "company">) =>
    t`Help me prep for my interview for the ${job.role} role at ${job.company}.`,
  replyMessage: (job: Pick<Job, "role" | "company">) =>
    t`Draft a reply to the offer for the ${job.role} role at ${job.company}.`,
  coachFailed: t`Couldn't start Coach. Try again.`,
  addTime: t`Add the interview time`,
  editTime: t`Edit the interview`,
  addOffer: t`Add the offer`,
  editOffer: t`Edit the offer`,
  interviewDate: t`Date`,
  interviewStart: t`Starts`,
  interviewEnd: t`Ends`,
  interviewPlace: t`Place`,
  interviewWith: t`With`,
  /** The interview band's title: the round, or just "Interview" for the first. */
  roundName: (round: number) => (round > 1 ? t`Round ${round}` : t`Interview`),
  /** Who the interview is with, after the place. */
  withPerson: (name: string) => t`with ${name}`,
  replyBy: t`Reply by`,
  offerTerms: t`Terms`,
  offerTermsPlaceholder: t`6 months · 8 million VND a month`,
  startsOn: t`Starts on`,
  save: t`Save`,
  cancel: t`Cancel`,
  notFound: t`This job isn't on your board.`,
  didntLoad: t`This job didn't load. Reload the page to try again.`,
  saveFailed: t`Couldn't save that change. Try again.`,
} as const

export const FILTERS = {
  show: t`Filter jobs`,
  label: t`Filters`,
  deadline: t`Deadline soon`,
  company: t`Company`,
  allCompanies: t`All companies`,
  cv: t`Needs a CV`,
  quiet: t`Quiet ${QUIET_STAMP_DAYS}+ days`,
  clear: t`Clear`,
  count: (n: number) => plural(n, { one: "# job", other: "# jobs" }),
} as const

/** "Sunday, Dec 6". */
export function longWeekdayDate(date: LocalDate, today: LocalDate): string {
  return `${weekdayName(dateParts(date).weekday, "long")}, ${monthDay(date, today)}`
}

/** The small date tile on the interview and offer blocks: "THU" over 3, or "DEC" over 6. */
export function dateTile(date: LocalDate, top: "weekday" | "month") {
  const d = dateParts(date)
  return {
    top: top === "weekday" ? weekdayName(d.weekday) : monthName(d.month),
    day: d.day,
  }
}

/** A job post's link as the meta line shows it: "lumiere.vn/careers". */
export function linkLabel(url: string): string {
  try {
    const { host, pathname } = new URL(url)
    return `${host.replace(/^www\./, "")}${pathname === "/" ? "" : pathname.replace(/\/$/, "")}`
  } catch {
    return url
  }
}

/** The job page's meta line, left to right, as W5.4, W5.12 and W5.17 write it. */
export function detailFacts(card: BoardCard, clock: Clock): string[] {
  const applied = card.appliedOn ? t`Applied ${monthDay(card.appliedOn, clock.today)}` : null
  switch (card.stage) {
    case STAGE.applied:
    case STAGE.interview:
      if (applied) return [applied]
      break
    case STAGE.offer:
      return [t`Offer ${monthDay(dayOf(card.stageEnteredAt, clock), clock.today)}`, applied].filter(
        (f): f is string => f !== null,
      )
    case STAGE.closed:
      return [stageFact(card, clock), activityFact(card, clock)]
    default:
      break
  }
  const saved = t`Saved ${relativeDay(dayOf(card.createdAt, clock), clock.today)}`
  return card.deadline ? [saved, t`Deadline ${monthDay(card.deadline, clock.today)}`] : [saved]
}
