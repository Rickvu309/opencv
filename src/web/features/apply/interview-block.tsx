import { useNavigate } from "@tanstack/react-router"
import { MessageCircle, Pencil, Plus } from "lucide-react"
import { type FormEvent, type InputHTMLAttributes, type ReactNode, useState } from "react"
import type { InterviewRound, Job } from "../../../domain/apply/job.ts"
import {
  type Clock,
  type Instant,
  LocalDate,
  compareInstants,
  localDateOf,
  wallTimeOf,
} from "../../../domain/time.ts"
import { JOB_PAGE, dateTile, roundTime } from "../../i18n/apply.ts"
import { Button, IconButton } from "../../ui/button.tsx"
import { toast } from "../../ui/toast.tsx"
import { useSendMessage } from "../coach/api.ts"
import type { SendJob } from "./job-detail.tsx"

/** The round the page shows: the next one ahead, else the latest. */
function shownRound(rounds: readonly InterviewRound[], now: Instant): InterviewRound | null {
  const timed = rounds.filter((r) => r.startsAt)
  const ahead = timed
    .filter((r) => compareInstants(r.startsAt as Instant, now) >= 0)
    .sort((a, b) => compareInstants(a.startsAt as Instant, b.startsAt as Instant))
  return ahead[0] ?? timed.at(-1) ?? rounds.at(-1) ?? null
}

/**
 * Opens the Coach panel on a new chat about one job, with the job attached, for Prep with
 * Coach (W5.12) and Draft a reply (W5.17).
 */
export function useAskAboutJob(): (job: Pick<Job, "number">, text: string) => Promise<void> {
  const send = useSendMessage()
  const navigate = useNavigate()
  return async (job, text) => {
    const chatId = crypto.randomUUID()
    const sent = await send(chatId, {
      messageId: crypto.randomUUID(),
      text,
      context: { jobNumbers: [job.number] },
    }).catch(() => null)
    if (!sent) {
      toast(JOB_PAGE.coachFailed)
      return
    }
    void navigate({ to: "/chats/$chatId", params: { chatId } })
  }
}

/** The dark band at the top of an Interview or Offer job, with the Coach's button. */
export function EventBand({
  tile,
  title,
  detail,
  coach,
  onCoach,
  onEdit,
  editLabel,
}: {
  tile: { top: string; day: number }
  title: string
  detail: string
  coach: string
  onCoach: () => void
  onEdit: () => void
  editLabel: string
}) {
  return (
    <div className="mt-5 flex items-center gap-3.5 rounded-14 bg-action p-4 text-ink-on-dark max-sm:flex-wrap">
      <div className="flex size-12 shrink-0 flex-col items-center justify-center rounded-8 bg-card leading-none">
        <span className="text-11 font-bold tracking-wide text-urgent uppercase">{tile.top}</span>
        <span className="mt-0.5 text-24 font-bold text-ink tabular-nums">{tile.day}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-15 font-medium max-sm:whitespace-normal">{title}</p>
        {detail && <p className="mt-0.5 truncate text-13 text-ink-on-dark/75">{detail}</p>}
      </div>
      <IconButton
        label={editLabel}
        onClick={onEdit}
        icon={<Pencil aria-hidden className="size-3.5" />}
        className="text-ink-on-dark/75 hover:bg-white/10 hover:text-ink-on-dark"
      />
      {/* A phone gives the round its line and the Coach button the next. */}
      <Button size="sm" onClick={onCoach} className="max-sm:h-11 max-sm:w-full">
        <MessageCircle aria-hidden className="size-3.5" />
        {coach}
      </Button>
    </div>
  )
}

export function AddBand({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-5 flex h-12 w-full items-center gap-2 rounded-14 border border-dashed border-line-strong px-4 text-14 text-ink-secondary hover:bg-chip hover:text-ink"
    >
      <Plus aria-hidden className="size-4" />
      {label}
    </button>
  )
}

export function BandForm({
  onSubmit,
  onCancel,
  children,
}: {
  onSubmit: (data: FormData) => void
  onCancel: () => void
  children: ReactNode
}) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    onSubmit(new FormData(event.currentTarget))
  }
  return (
    <form
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation()
          onCancel()
        }
      }}
      className="mt-5 grid grid-cols-2 gap-3 rounded-14 border border-line bg-panel p-4"
    >
      {children}
      <div className="col-span-2 flex justify-end gap-2">
        <Button size="sm" variant="text" onClick={onCancel}>
          {JOB_PAGE.cancel}
        </Button>
        <Button size="sm" variant="dark" type="submit">
          {JOB_PAGE.save}
        </Button>
      </div>
    </form>
  )
}

export function Field({
  label,
  wide = false,
  ...input
}: { label: string; wide?: boolean } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={wide ? "col-span-2 block" : "block"}>
      <span className="text-12 font-medium text-ink-secondary">{label}</span>
      <input
        {...input}
        className="mt-1 h-9 w-full rounded-8 border border-line bg-card px-3 text-14 text-ink outline-none focus:border-focus"
      />
    </label>
  )
}

/** A form field's trimmed text, or null when empty. */
export const formText = (data: FormData, key: string) => {
  const value = data.get(key)
  return typeof value === "string" && value.trim() ? value.trim() : null
}

/** A date input's value as a calendar date, or null. */
export const formDate = (data: FormData, key: string) => {
  const parsed = LocalDate.safeParse(data.get(key))
  return parsed.success ? parsed.data : null
}

/** W5.12: the next interview round, and the form to add or change it. */
export function InterviewBlock({ job, clock, send }: { job: Job; clock: Clock; send: SendJob }) {
  const [editing, setEditing] = useState(false)
  const ask = useAskAboutJob()
  const round = shownRound(job.interviews, clock.now)

  if (editing) {
    const on = round?.startsAt ? localDateOf(round.startsAt, clock.zone) : clock.today
    return (
      <BandForm
        onCancel={() => setEditing(false)}
        onSubmit={(data) => {
          const start = formText(data, "start")
          const date = formDate(data, "on")
          if (!start || !date) return
          setEditing(false)
          void send("job.setInterview", {
            roundId: round?.id ?? null,
            on: date,
            start,
            end: formText(data, "end"),
            place: formText(data, "place"),
            with: formText(data, "with"),
          })
        }}
      >
        <Field
          label={JOB_PAGE.interviewDate}
          name="on"
          type="date"
          required
          defaultValue={on}
          wide
        />
        <Field
          label={JOB_PAGE.interviewStart}
          name="start"
          type="time"
          required
          defaultValue={round?.startsAt ? wallTimeOf(round.startsAt, clock.zone) : "10:00"}
        />
        <Field
          label={JOB_PAGE.interviewEnd}
          name="end"
          type="time"
          defaultValue={round?.endsAt ? wallTimeOf(round.endsAt, clock.zone) : ""}
        />
        <Field
          label={JOB_PAGE.interviewPlace}
          name="place"
          maxLength={200}
          defaultValue={round?.place ?? ""}
        />
        <Field
          label={JOB_PAGE.interviewWith}
          name="with"
          maxLength={200}
          defaultValue={round?.with ?? ""}
        />
      </BandForm>
    )
  }

  if (!round?.startsAt) return <AddBand label={JOB_PAGE.addTime} onClick={() => setEditing(true)} />
  const name = JOB_PAGE.roundName(round.round)
  return (
    <EventBand
      tile={dateTile(localDateOf(round.startsAt, clock.zone), "weekday")}
      title={`${name}, ${roundTime(round.startsAt, round.endsAt, clock)}`}
      detail={[round.place, round.with && JOB_PAGE.withPerson(round.with)]
        .filter(Boolean)
        .join(" · ")}
      coach={JOB_PAGE.prepWithCoach}
      onCoach={() => void ask(job, JOB_PAGE.prepMessage(job))}
      onEdit={() => setEditing(true)}
      editLabel={JOB_PAGE.editTime}
    />
  )
}
