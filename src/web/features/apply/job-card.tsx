import { Calendar, CircleAlert, Clock3, FileText, Mail, Plus, RefreshCw } from "lucide-react"
import type { BoardCard } from "../../../domain/apply/job.ts"
import { STAGE, stageSpec } from "../../../domain/apply/stages.ts"
import { boardStamp, cardEvent } from "../../../domain/apply/stamps.ts"
import type { Clock } from "../../../domain/time.ts"
import { STAGE_LABELS, activityFact, eventCopy, stageFact, stampCopy } from "../../i18n/apply.ts"
import { cx } from "../../ui/cx.ts"
import { Stamp } from "../../ui/stamp.tsx"
import { TONES } from "./tones.ts"

const EVENT_ICONS = {
  follow_up_today: Mail,
  moves_to_not_now: Clock3,
  next_round: Calendar,
  reply_by: Calendar,
} as const

const EVENT_TONES = { urgent: "text-urgent", quiet: "text-ink-muted", plain: "text-ink" } as const

// Where each stamp sits on the card's top edge, as drawn on W5.3, W5.13 and W5.16.
const STAMP_SPOTS = {
  urgent: "-top-3.5 right-0",
  quiet: "-top-3.5 right-0",
  outlined: "-top-3 right-0",
  filled: "-top-3 right-5",
} as const

/** One job on the board (W5.3). Screen readers hear the stage, company, role and stamp as text. */
export function JobCard({ card, clock }: { card: BoardCard; clock: Clock }) {
  const tone = TONES[stageSpec(card.stage).tone]
  const stamp = boardStamp(card, clock)
  const event = cardEvent(card, clock)
  const closed = card.stage === STAGE.closed
  const EventIcon = event ? EVENT_ICONS[event.kind] : null
  const eventText = event ? eventCopy(event, clock) : null
  const stampText = stamp ? stampCopy(stamp) : null

  return (
    <li>
      <article
        aria-label={`${card.role}, ${card.company}`}
        className="relative rounded-14 border border-line bg-card px-4 pt-3.5 pb-4 shadow-card"
      >
        <span className="sr-only">{STAGE_LABELS[card.stage]}. </span>
        <p className={cx("flex min-w-0 items-center gap-2 text-12", stampText && "pr-16")}>
          <span className="shrink-0 text-ink-muted tabular-nums">
            <span className="sr-only">Job </span>
            {card.number}
          </span>
          <span aria-hidden className="h-3 w-px shrink-0 bg-line" />
          <span className={cx("truncate font-semibold tracking-wide uppercase", tone.text)}>
            {card.company}
          </span>
        </p>
        <h3
          className={cx(
            "mt-2 line-clamp-2 text-18 font-bold break-words",
            closed ? "text-ink-muted" : "text-ink",
            stampText && "pr-14",
          )}
        >
          {card.role}
        </h3>
        <p className="mt-1.5 flex min-w-0 items-center gap-2 text-11 font-medium tracking-wide text-ink-meta uppercase">
          <span className="truncate">{stageFact(card, clock)}</span>
          <span aria-hidden className="h-3 w-px shrink-0 bg-line" />
          <span className="flex min-w-0 items-center gap-1.5">
            {!(closed && card.closeReason) && (
              <>
                <RefreshCw aria-hidden className="size-3 shrink-0" />
                <span className="sr-only">Last activity </span>
              </>
            )}
            <span className="truncate">{activityFact(card, clock)}</span>
          </span>
        </p>
        {EventIcon && eventText && (
          <p className={cx("mt-2 flex items-center gap-1.5 text-13", EVENT_TONES[eventText.tone])}>
            <EventIcon aria-hidden className="size-3.5 shrink-0" />
            {eventText.text}
          </p>
        )}
        <CvChip cv={card.cv} />
        {stampText && (
          <Stamp
            tone={stampText.tone}
            label={stampText.label}
            value={stampText.value}
            unit={stampText.unit}
            className={cx("absolute", STAMP_SPOTS[stampText.tone])}
          />
        )}
      </article>
    </li>
  )
}

/** The linked CV, or the way to add one. Linking a CV arrives with the job page. */
function CvChip({ cv }: { cv: BoardCard["cv"] }) {
  const pill = "mt-3 inline-flex h-7 max-w-full items-center gap-1.5 rounded-full px-2.5 text-13"
  if (cv && "title" in cv) {
    return (
      <p className={cx(pill, "bg-chip text-ink")}>
        <FileText aria-hidden className="size-3.5 shrink-0 text-ink-secondary" />
        <span className="truncate">{cv.title}</span>
      </p>
    )
  }
  const add = (
    <>
      <Plus aria-hidden className="size-3.5 shrink-0" />
      Add a CV
    </>
  )
  if (cv) {
    return (
      <p className={cx(pill, "bg-chip text-ink-muted")}>
        <CircleAlert aria-hidden className="size-3.5 shrink-0" />
        CV deleted
        <span aria-hidden className="h-3 w-px bg-line-strong" />
        <span className="flex items-center gap-1 text-ink">{add}</span>
      </p>
    )
  }
  return <p className={cx(pill, "border border-line-strong text-ink-secondary")}>{add}</p>
}
