import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { Link, getRouteApi, useRouter } from "@tanstack/react-router"
import { ChevronDown, ChevronRight, FileText, Link2, X } from "lucide-react"
import { type RefObject, useContext, useEffect, useRef, useState } from "react"
import { useHotkeys } from "react-hotkeys-hook"
import type { BoardCard, CvChoice, Job, JobDetail, JobId } from "../../../domain/apply/job.ts"
import { STAGE, stageSpec } from "../../../domain/apply/stages.ts"
import { detailStamp } from "../../../domain/apply/stamps.ts"
import { type CommandId, type UserId, idSourceFor } from "../../../domain/ids.ts"
import { type CommandName, type InputOf, commandByName } from "../../../domain/registry.ts"
import type { Clock } from "../../../domain/time.ts"
import {
  JOB_PAGE,
  STAGE_LABELS,
  detailFacts,
  linkLabel,
  monthDay,
  stampCopy,
} from "../../i18n/apply.ts"
import { useCompact } from "../../lib/compact.ts"
import {
  type DataKey,
  type PersonRequest,
  usePersonCache,
  usePersonQuery,
} from "../../lib/person-query.ts"
import { MainPanel, PanelEmpty } from "../../shell/main-panel.tsx"
import { Button, IconButton, buttonClass } from "../../ui/button.tsx"
import { cx } from "../../ui/cx.ts"
import { Stamp } from "../../ui/stamp.tsx"
import { Activity } from "./activity.tsx"
import { BoardViewContext } from "./board-view.ts"
import { useBoardActions } from "./card-menu.tsx"
import { CvMenu } from "./cv-menu.tsx"
import { InterviewBlock } from "./interview-block.tsx"
import { MoveRail } from "./move-rail.tsx"
import { MoveSheet } from "./move-sheet.tsx"
import { Notes } from "./notes.tsx"
import { OfferBlock } from "./offer-block.tsx"
import { Steps } from "./steps.tsx"
import { TONES } from "./tones.ts"

export const JOB: DataKey = ["job"]
export const jobKey = (number: number): DataKey => ["job", String(number)]
export const JOB_STALE_MS = 15_000

export const readJob =
  (number: number) =>
  async (request: PersonRequest): Promise<JobDetail | null> => {
    const res = await request("/api/reads/job.read", {
      method: "POST",
      body: JSON.stringify({ input: { number } }),
    })
    if (res.status === 404) return null
    if (!res.ok) throw new Error(`job.read ${res.status}`)
    return (await res.json()) as JobDetail
  }

/**
 * Sends a command about this job through the board's queue, with the page updated before it
 * leaves. The job's id is filled in.
 */
export type SendJob = <N extends CommandName>(
  name: N,
  input: Omit<InputOf<N>, "jobId">,
) => Promise<boolean>

const appRoute = getRouteApi("/_app")
const detailRoute = getRouteApi("/_app/apply/$jobNumber")

/** The card fields a job command can change, so the board behind the page stays current. */
const cardFields = (job: Job): Partial<BoardCard> => ({
  role: job.role,
  company: job.company,
  deadline: job.deadline,
  replyBy: job.replyBy,
  cvPaperId: job.cvPaperId,
  lastActivityAt: job.lastActivityAt,
  rounds: job.interviews.map((r) => ({ round: r.round, startsAt: r.startsAt })),
})

function useSendJob(number: number, clock: Clock): SendJob {
  const actions = useBoardActions()
  const { me } = appRoute.useRouteContext()
  const cache = usePersonCache(me.id)
  const key = jobKey(number)

  return async (name, fields) => {
    const commandId = crypto.randomUUID() as CommandId
    await cache.cancel(key)
    const current = cache.get<JobDetail | null>(key)
    if (!current) return false
    const input = { ...fields, jobId: current.job.id as JobId }
    const ran = commandByName(name)?.run(new Map([[current.job.id, current.job]]), input, {
      clock,
      ids: idSourceFor(me.id as UserId, commandId),
      actor: { kind: "person", userId: me.id as UserId },
    })
    const job = ran?.ok ? (ran.value.next.get(current.job.id) as Job | undefined) : undefined
    if (job) cache.set<JobDetail | null>(key, (d) => (d ? { ...d, job } : d))
    const card = job ? cardFields(job) : {}
    const ok = await actions.edit({ commandId, name, input, card })
    if (!ok) void cache.invalidate(key)
    return ok
  }
}

/** Escape closes the page unless a menu or dialog is open on top of it. */
const popupOpen = () =>
  Boolean(document.querySelector("[role=menu], [role=dialog], [role=alertdialog]"))

/** W5.4, W5.12 and W5.17: one job, over the board it came from. */
export function JobDetailPage() {
  const { jobNumber } = detailRoute.useParams()
  const navigate = detailRoute.useNavigate()
  const number = /^[1-9]\d{0,8}$/.test(jobNumber) ? Number(jobNumber) : null
  const view = useContext(BoardViewContext)
  const card = (number && view?.cards.find((c) => c.number === number)) || null
  const { me } = appRoute.useRouteContext()
  const detail = usePersonQuery(me.id, jobKey(number ?? 0), readJob(number ?? 0), {
    enabled: number !== null,
    staleTime: JOB_STALE_MS,
  })
  const heading = useRef<HTMLHeadingElement>(null)
  const compact = useCompact()
  // The phone header's chevron goes back to the board on the stage it showed.
  const board = useRouter().buildLocation({ to: "/apply", search: (prev) => prev }).href

  const close = () => {
    void navigate({ to: "/apply", search: (prev) => prev, resetScroll: false })
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(`[data-job-number="${number}"]`)
        ?.focus({ preventScroll: true }),
    )
  }
  useHotkeys("escape", () => {
    if (!popupOpen()) close()
  })

  // biome-ignore lint/correctness/useExhaustiveDependencies: move focus once the job is named
  useEffect(() => heading.current?.focus({ preventScroll: true }), [card?.id])

  const missing = number === null || (view?.status === "success" && !card) || detail.data === null
  const failed = view?.status === "error" || detail.isError

  return (
    <div className="absolute inset-0 flex min-h-0 min-w-0 flex-col">
      <MainPanel back={{ href: board, label: t`Apply` }}>
        <header className="sticky top-0 z-10 flex h-11 shrink-0 items-center gap-2 border-b border-rule bg-panel px-4 max-sm:hidden">
          <nav aria-label={t`Breadcrumb`} className="min-w-0 flex-1">
            <ol className="flex min-w-0 items-center gap-2 text-13">
              <li>
                <Link
                  to="/apply"
                  search={(prev) => prev}
                  resetScroll={false}
                  className="rounded-4 text-ink-muted hover:text-ink"
                >
                  <Trans>Apply</Trans>
                </Link>
              </li>
              {card && (
                <li
                  aria-current="page"
                  className="flex min-w-0 items-center gap-2 font-medium text-ink"
                >
                  <ChevronRight aria-hidden className="size-3.5 shrink-0 text-ink-muted" />
                  <span className="truncate">{card.role}</span>
                </li>
              )}
            </ol>
          </nav>
          <IconButton
            label={JOB_PAGE.close}
            onClick={close}
            icon={<X aria-hidden className="size-4" />}
          />
        </header>
        {failed ? (
          <PanelEmpty>{JOB_PAGE.didntLoad}</PanelEmpty>
        ) : missing ? (
          <div className="flex h-full min-h-40 flex-col items-center justify-center gap-4 p-6 text-center text-14 text-ink-muted">
            <p>{JOB_PAGE.notFound}</p>
            <Link to="/apply" search={(prev) => prev} className={buttonClass("dark", "lg")}>
              {JOB_PAGE.backToApply}
            </Link>
          </div>
        ) : card && view ? (
          <div className="flex items-start justify-center gap-6 px-6 pt-5 pb-10 max-sm:px-4 max-sm:pt-4">
            <JobSheet
              card={card}
              detail={detail.data ?? null}
              clock={view.clock}
              number={card.number}
              headingRef={heading}
            />
            {!compact && <MoveRail card={card} />}
          </div>
        ) : null}
      </MainPanel>
    </div>
  )
}

function JobSheet({
  card,
  detail,
  clock,
  number,
  headingRef,
}: {
  card: BoardCard
  detail: JobDetail | null
  clock: Clock
  number: number
  headingRef: RefObject<HTMLHeadingElement | null>
}) {
  const send = useSendJob(number, clock)
  const compact = useCompact()
  const stamp = detailStamp(card, clock)
  const stampText = stamp ? stampCopy(stamp) : null
  const tone = TONES[stageSpec(card.stage).tone]
  const job = detail?.job
  const url = job?.url ?? null

  return (
    <article className="relative w-160 max-w-full min-w-0 rounded-18 border border-line bg-card px-7.5 pt-6 pb-7 shadow-card max-sm:px-5 max-sm:pt-5 max-sm:pb-6">
      <p className="flex items-center gap-2 text-12 max-sm:items-baseline">
        <span className="text-ink-muted tabular-nums">
          <span className="sr-only">
            <Trans>Job</Trans>{" "}
          </span>
          {card.number}
        </span>
        <span aria-hidden className="h-3 w-px bg-line" />
        <span
          className={cx("min-w-0 font-semibold tracking-wide break-words uppercase", tone.text)}
        >
          {card.company}
        </span>
      </p>
      <h1
        ref={headingRef}
        tabIndex={-1}
        className={cx(
          "mt-3 text-28 font-bold break-words text-ink outline-none max-sm:text-24",
          stampText && "pr-20",
        )}
      >
        {card.role}
      </h1>
      <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-rule pb-5 text-12 font-medium tracking-wide text-ink-meta uppercase">
        {detailFacts(card, clock).map((fact, i) => (
          <span key={fact} className="flex items-center gap-2">
            {i > 0 && <span aria-hidden className="h-3 w-px bg-line" />}
            {fact}
          </span>
        ))}
        {url && (
          <span className="flex min-w-0 items-center gap-2">
            <span aria-hidden className="h-3 w-px bg-line" />
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-w-0 items-center gap-1.5 hover:text-ink"
            >
              <Link2 aria-hidden className="size-3.5 shrink-0" />
              <span className="truncate">{linkLabel(url)}</span>
            </a>
          </span>
        )}
      </p>
      {stampText && (
        <Stamp
          tone={stampText.tone}
          label={stampText.label}
          value={stampText.value}
          unit={stampText.unit}
          className="absolute -top-4 -right-3"
        />
      )}
      {job && detail ? (
        <>
          {card.stage === STAGE.interview && <InterviewBlock job={job} clock={clock} send={send} />}
          {card.stage === STAGE.offer && <OfferBlock job={job} clock={clock} send={send} />}
          {compact && <StageRow card={card} />}
          <CvRow card={card} detail={detail} clock={clock} />
          <Steps job={job} today={clock.today} send={send} />
          <Notes key={job.id} job={job} send={send} />
          <Activity activity={detail.activity} clock={clock} />
        </>
      ) : (
        <div aria-hidden className="mt-5 h-48 animate-pulse rounded-14 bg-chip/60" />
      )}
    </article>
  )
}

/** A phone's stage control in place of the Move to rail: the stage now, and the sheet to move. */
function StageRow({ card }: { card: BoardCard }) {
  const actions = useBoardActions()
  const [open, setOpen] = useState(false)
  const label = STAGE_LABELS[card.stage]
  return (
    <div className="mt-5">
      <h2 className="text-14 font-semibold text-ink">{JOB_PAGE.stage}</h2>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`${JOB_PAGE.stage}: ${label}`}
        onClick={() => setOpen(true)}
        className="mt-2 flex h-12 w-full items-center gap-2.5 rounded-10 border border-line-strong bg-card px-4 text-15 text-ink transition-[background-color] duration-(--duration-micro) ease-micro select-none active:bg-pressed"
      >
        <span
          aria-hidden
          className={cx("size-2 shrink-0 rounded-full", TONES[stageSpec(card.stage).tone].dot)}
        />
        <span className="min-w-0 flex-1 truncate text-left">{label}</span>
        <ChevronDown aria-hidden className="size-4 shrink-0 text-ink-secondary" />
      </button>
      <MoveSheet
        card={card}
        open={open}
        onOpenChange={setOpen}
        onMove={(to) => actions.move(card, to)}
      />
    </div>
  )
}

/** The CV the person applied with, or the linked one, or the way to add one (W5.15). */
function CvRow({ card, detail, clock }: { card: BoardCard; detail: JobDetail; clock: Clock }) {
  const { me } = appRoute.useRouteContext()
  const cache = usePersonCache(me.id)
  const actions = useBoardActions()
  const { job, sent, cv } = detail
  const link = (picked: CvChoice) => {
    cache.set<JobDetail | null>(jobKey(card.number), (d) =>
      d ? { ...d, cv: picked, job: { ...d.job, cvPaperId: picked.id } } : d,
    )
    actions.linkCv(card, picked)
  }
  const menu = (label: string, variant: "outline" | "text") => (
    <CvMenu
      jobId={job.id}
      role={job.role}
      linkedId={job.cvPaperId}
      onPick={link}
      onTailored={() => void cache.invalidate(jobKey(card.number))}
      trigger={
        <Button size="sm" variant={variant}>
          {label}
        </Button>
      }
    />
  )

  let title: string
  let line: string
  let open: string | null = null
  if (sent && job.appliedOn) {
    title = sent.title
    line = t`Sent ${monthDay(job.appliedOn, clock.today)}`
    open = sent.paperId
  } else if (cv && "title" in cv) {
    title = cv.title
    line = JOB_PAGE.linkedCv
    open = cv.id
  } else {
    title = cv ? JOB_PAGE.cvDeleted : JOB_PAGE.addCv
    line = ""
  }

  return (
    <div className="mt-5 flex items-center gap-3 rounded-14 bg-chip/70 p-3.5">
      <span className="flex h-11 w-9 shrink-0 items-center justify-center rounded-6 border border-line bg-card">
        <FileText aria-hidden className="size-4 text-ink-secondary" />
      </span>
      <div className="min-w-0 flex-1">
        <p
          className={cx(
            "truncate text-15 font-medium max-sm:whitespace-normal",
            open ? "text-ink" : "text-ink-muted",
          )}
        >
          {title}
        </p>
        {line && <p className="truncate text-13 text-ink-muted">{line}</p>}
      </div>
      {!sent && (open ? menu(JOB_PAGE.changeCv, "text") : menu(JOB_PAGE.addCv, "outline"))}
      {open && (
        <Link
          to="/paper/$id"
          params={{ id: open }}
          className="inline-flex h-8 items-center rounded-full border border-line-strong bg-card px-3 text-13 font-medium text-ink hover:bg-chip"
        >
          {JOB_PAGE.openCv}
        </Link>
      )}
    </div>
  )
}
