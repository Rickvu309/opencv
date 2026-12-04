import { Trans } from "@lingui/react/macro"
import { Calendar, CircleAlert, Clock3, FileText, Mail, Plus, RefreshCw } from "lucide-react"
import { useNavigate } from "@tanstack/react-router"
import {
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  memo,
  useEffect,
  useRef,
  useState,
} from "react"
import type { BoardCard } from "../../../domain/apply/job.ts"
import { CLOSE_REASONS, STAGE, stageSpec } from "../../../domain/apply/stages.ts"
import { boardStamp, cardEvent } from "../../../domain/apply/stamps.ts"
import type { Clock } from "../../../domain/time.ts"
import {
  CLOSE_REASON_LABELS,
  STAGE_LABELS,
  activityFact,
  eventCopy,
  stageFact,
  stampCopy,
} from "../../i18n/apply.ts"
import { useCompact } from "../../lib/compact.ts"
import { usePersonCache } from "../../lib/person-query.ts"
import { cx } from "../../ui/cx.ts"
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../../ui/menu.tsx"
import { Stamp } from "../../ui/stamp.tsx"
import { CardMenu, useBoardActions } from "./card-menu.tsx"
import { CvMenu } from "./cv-menu.tsx"
import { useDraggableJob } from "./drag.tsx"
import { JOB_STALE_MS, jobKey, readJob } from "./job-detail.tsx"
import { MoveSheet } from "./move-sheet.tsx"
import { TONES } from "./tones.ts"

/** The board sends this to a focused card when `S` is pressed. */
export const OPEN_MOVE_TO = "opencv:move-to"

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

/**
 * One job on the board (W5.3). Screen readers hear the stage, company, role and stamp as
 * text. It drags by pointer, and `S` or the "…" menu moves it by keyboard. A phone moves it
 * only through the menu.
 */
export const JobCard = memo(function JobCard({
  card,
  clock,
  landed,
}: {
  card: BoardCard
  clock: Clock
  /** Bumped each time this card lands from a move, to flash where it is now. */
  landed: number
}) {
  const ref = useRef<HTMLElement>(null)
  const flash = useRef<HTMLSpanElement>(null)
  const [menu, setMenu] = useState<"all" | "move" | null>(null)
  const navigate = useNavigate()
  const actions = useBoardActions()
  const cache = usePersonCache(actions.personId)
  const compact = useCompact()
  // A phone moves a job through Move to, never by drag: a held card would fight the swipe.
  useDraggableJob(ref, card.id, !compact)
  // A phone shows Move to alone as a sheet, not as the menu.
  const sheet = compact && menu === "move"

  const open = () =>
    void navigate({
      to: "/apply/$jobNumber",
      params: { jobNumber: String(card.number) },
      search: (prev) => prev,
    })
  // A click on the card opens it, unless it landed on one of the card's own controls.
  const onClick = (event: MouseEvent) => {
    if ((event.target as Element).closest("button, a, [role=menu]")) return
    open()
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter" && event.target === ref.current) open()
  }
  const prefetch = () =>
    void cache.prefetch(jobKey(card.number), readJob(card.number), { staleTime: JOB_STALE_MS })

  useEffect(() => {
    const element = ref.current
    const open = () => setMenu("move")
    element?.addEventListener(OPEN_MOVE_TO, open)
    return () => element?.removeEventListener(OPEN_MOVE_TO, open)
  }, [])

  useEffect(() => {
    if (landed === 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    flash.current?.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 700,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
    })
  }, [landed])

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
        ref={ref}
        tabIndex={0}
        data-job-id={card.id}
        data-job-number={card.number}
        aria-label={`${card.role}, ${card.company}`}
        onClick={onClick}
        onKeyDown={onKeyDown}
        onPointerEnter={prefetch}
        onFocus={prefetch}
        className={cx(
          "group/card relative cursor-grab rounded-14 border border-line bg-card px-4 pt-3.5 pb-4 shadow-card",
          "data-dragging:opacity-40",
        )}
      >
        <span
          ref={flash}
          aria-hidden
          className={cx(
            "pointer-events-none absolute -inset-px rounded-14 border-2 border-current opacity-0",
            tone.text,
          )}
        />
        <span className="sr-only">{STAGE_LABELS[card.stage]}. </span>
        {/* Without a stamp, a phone keeps the corner for the "…" button it always shows. */}
        <p
          className={cx(
            "flex min-w-0 items-center gap-2 text-12",
            stampText ? "pe-19" : "max-sm:pe-9",
          )}
        >
          <span className="shrink-0 text-ink-muted tabular-nums">
            <span className="sr-only">
              <Trans>Job</Trans>{" "}
            </span>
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
            stampText && "pe-18",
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
                <span className="sr-only">
                  <Trans>Last activity</Trans>{" "}
                </span>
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
        {closed && !card.closeReason ? <ReasonChip card={card} /> : <CvChip card={card} />}
        {stampText && (
          <Stamp
            tone={stampText.tone}
            label={stampText.label}
            value={stampText.value}
            unit={stampText.unit}
            className={cx("absolute", STAMP_SPOTS[stampText.tone])}
          />
        )}
        <CardMenu
          card={card}
          corner={stampText ? "bottom" : "top"}
          open={menu !== null && !sheet}
          moveOnly={menu === "move"}
          onOpenChange={(open) => setMenu((m) => (open ? (m ?? "all") : null))}
          onMoveOnly={() => setMenu("move")}
        />
        {compact && (
          <MoveSheet
            card={card}
            open={sheet}
            onOpenChange={(open) => !open && setMenu(null)}
            onMove={(to) => actions.move(card, to)}
          />
        )}
      </article>
    </li>
  )
})

/** A job closed without a reason, by drag or Move to, offers the reasons on the card. */
function ReasonChip({ card }: { card: BoardCard }) {
  const actions = useBoardActions()
  return (
    <Menu>
      <MenuTrigger className="mt-3 inline-flex h-7 items-center gap-1.5 rounded-full border border-line-strong px-2.5 text-13 text-ink-secondary hover:bg-chip">
        <Plus aria-hidden className="size-3.5" />
        <Trans>Add a reason</Trans>
      </MenuTrigger>
      <MenuPopup>
        {CLOSE_REASONS.map((reason) => (
          <MenuItem key={reason} onClick={() => actions.setReason(card, reason)}>
            {CLOSE_REASON_LABELS[reason]}
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  )
}

/** The linked CV, or the W5.15 menu to add one. */
function CvChip({ card }: { card: BoardCard }) {
  const actions = useBoardActions()
  const { cv } = card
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
      <Trans>Add a CV</Trans>
    </>
  )
  const menu = (trigger: ReactElement<Record<string, unknown>>) => (
    <CvMenu
      jobId={card.id}
      role={card.role}
      linkedId={null}
      trigger={trigger}
      onPick={(picked) => actions.linkCv(card, picked)}
    />
  )
  if (cv) {
    return (
      <p className={cx(pill, "bg-chip text-ink-muted")}>
        <CircleAlert aria-hidden className="size-3.5 shrink-0" />
        <Trans>CV deleted</Trans>
        <span aria-hidden className="h-3 w-px bg-line-strong" />
        {menu(
          <button
            type="button"
            className="flex items-center gap-1 rounded-full text-ink hover:underline"
          >
            {add}
          </button>,
        )}
      </p>
    )
  }
  return menu(
    <button
      type="button"
      className={cx(
        pill,
        "border border-line-strong text-ink-secondary hover:bg-chip hover:text-ink data-popup-open:bg-chip",
      )}
    >
      {add}
    </button>,
  )
}
