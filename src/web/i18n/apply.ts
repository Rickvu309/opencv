import type { JobActivity } from "../../domain/apply/activity.ts"
import type { BoardCard, Job, Step } from "../../domain/apply/job.ts"
import {
  QUIET_MOVE_DAYS,
  QUIET_STAMP_DAYS,
  STAGE,
  STAGES,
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

// English copy for the Apply board. The Record types make the compiler ask for a label
// whenever a stage or a reason is added; OC-17 moves these into Lingui catalogs.

export const STAGE_LABELS = Object.fromEntries(STAGES.map((s) => [s.id, s.name])) as Record<
  StageId,
  string
>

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

/** "Dec 6", with the year when the date is more than half a year from today. */
export function monthDay(date: LocalDate, today: LocalDate): string {
  const d = dateParts(date)
  const text = `${MONTHS[d.month - 1]} ${d.day}`
  return Math.abs(daysBetween(today, date)) <= 182 ? text : `${text}, ${d.year}`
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

/** Seeded steps are stored as these keys, so OC-17 can translate them. */
export const STEP_LABELS: Record<StepTemplate, string> = {
  save_post: "Save the job post",
  tailor_cv: "Tailor my CV",
  send_application: "Send the application",
  follow_up: "Follow up a week later",
  research_company: "Research the company",
  practise_questions: "Practise interview questions",
  read_offer: "Read the offer letter",
  ask_start_date: "Ask about the start date",
  reply: "Reply to the offer",
}

/** A step as the person reads it. "Reply" names the reply-by date once the job has one. */
export function stepLabel(step: Step, job: Pick<Job, "replyBy">, today: LocalDate): string {
  if (!step.template) return step.label ?? ""
  if (step.template === "reply" && job.replyBy) return `Reply by ${monthDay(job.replyBy, today)}`
  return STEP_LABELS[step.template]
}

export function activityLine(entry: JobActivity): string {
  return entry.kind === "saved" ? "You saved this job" : `Moved to ${STAGE_LABELS[entry.to]}`
}

/** "2h ago", "yesterday", "Oct 14": when a CV was last edited, for the W5.15 menu. */
export function editedAgo(at: Instant, clock: Clock): string {
  const minutes = Math.max(0, Math.round(-compareInstants(at, clock.now) / 60_000))
  if (minutes < 1) return "Edited just now"
  if (minutes < 60) return `Edited ${minutes}m ago`
  const day = dayOf(at, clock)
  if (day === clock.today) return `Edited ${Math.floor(minutes / 60)}h ago`
  return `Edited ${relativeDay(day, clock.today)}`
}

/** The time of an interview round: "10:00 to 10:45". */
export function roundTime(startsAt: Instant, endsAt: Instant | null, clock: Clock): string {
  const start = wallTimeOf(startsAt, clock.zone)
  return endsAt ? `${start} to ${wallTimeOf(endsAt, clock.zone)}` : start
}

/** W5.4, W5.12, W5.15 and W5.17. */
export const JOB_PAGE = {
  steps: "Steps",
  addStep: "Add a step",
  stepPlaceholder: "Write a step",
  removeStep: "Remove step",
  notes: "Notes",
  notePlaceholder: "Add a note",
  activity: "Activity",
  moveTo: "Move to",
  close: "Close",
  openCv: "Open CV",
  addCv: "Add a CV",
  changeCv: "Change CV",
  cvDeleted: "CV deleted",
  linkedCv: "Linked to this job",
  yourCvs: "Your CVs",
  noCvs: "No CVs yet. Make one in Paper.",
  tailor: "Tailor a copy with Coach",
  prepWithCoach: "Prep with Coach",
  draftReply: "Draft a reply",
  prepMessage: (job: Pick<Job, "role" | "company">) =>
    `Help me prep for my interview for the ${job.role} role at ${job.company}.`,
  replyMessage: (job: Pick<Job, "role" | "company">) =>
    `Draft a reply to the offer for the ${job.role} role at ${job.company}.`,
  coachFailed: "Couldn't start Coach. Try again.",
  addTime: "Add the interview time",
  editTime: "Edit the interview",
  addOffer: "Add the offer",
  editOffer: "Edit the offer",
  interviewDate: "Date",
  interviewStart: "Starts",
  interviewEnd: "Ends",
  interviewPlace: "Place",
  interviewWith: "With",
  replyBy: "Reply by",
  offerTerms: "Terms",
  offerTermsPlaceholder: "6 months · 8 million VND a month",
  startsOn: "Starts on",
  save: "Save",
  cancel: "Cancel",
  notFound: "This job isn't on your board.",
  didntLoad: "This job didn't load. Reload the page to try again.",
  saveFailed: "Couldn't save that change. Try again.",
} as const

export const FILTERS = {
  show: "Filter jobs",
  label: "Filters",
  deadline: "Deadline soon",
  company: "Company",
  allCompanies: "All companies",
  cv: "Needs a CV",
  quiet: `Quiet ${QUIET_STAMP_DAYS}+ days`,
  clear: "Clear",
  count: (n: number) => (n === 1 ? "1 job" : `${n} jobs`),
} as const

const LONG_WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

/** "Sunday, Dec 6". */
export function longWeekdayDate(date: LocalDate, today: LocalDate): string {
  return `${LONG_WEEKDAYS[dateParts(date).weekday - 1]}, ${monthDay(date, today)}`
}

/** The small date tile on the interview and offer blocks: "THU" over 3, or "DEC" over 6. */
export function dateTile(date: LocalDate, top: "weekday" | "month") {
  const d = dateParts(date)
  return {
    top: top === "weekday" ? (WEEKDAYS[d.weekday - 1] ?? "") : (MONTHS[d.month - 1] ?? ""),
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
  const applied = card.appliedOn ? `Applied ${monthDay(card.appliedOn, clock.today)}` : null
  switch (card.stage) {
    case STAGE.applied:
    case STAGE.interview:
      if (applied) return [applied]
      break
    case STAGE.offer:
      return [`Offer ${monthDay(dayOf(card.stageEnteredAt, clock), clock.today)}`, applied].filter(
        (f): f is string => f !== null,
      )
    case STAGE.closed:
      return [stageFact(card, clock), activityFact(card, clock)]
    default:
      break
  }
  const saved = `Saved ${relativeDay(dayOf(card.createdAt, clock), clock.today)}`
  return card.deadline ? [saved, `Deadline ${monthDay(card.deadline, clock.today)}`] : [saved]
}
