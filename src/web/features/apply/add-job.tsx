import { t } from "@lingui/core/macro"
import { ArrowUpRight, CircleAlert, Clipboard, FileText, X } from "lucide-react"
import {
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react"
import { z } from "zod"
import type { JobDraft } from "../../../domain/apply/commands/job-add.ts"
import { StageId } from "../../../domain/apply/stages.ts"
import { toNfc } from "../../../domain/text.ts"
import { Instant, LocalDate, formatDayMonthYear, parseDayMonthYear } from "../../../domain/time.ts"
import { ADD_JOB, STAGE_LABELS } from "../../i18n/apply.ts"
import { browserZone, limitStopLine } from "../../i18n/coach.ts"
import { personFetch } from "../../lib/session.ts"
import { Button } from "../../ui/button.tsx"
import { cx } from "../../ui/cx.ts"
import { Input } from "../../ui/input.tsx"

const DuplicateJob = z.object({
  id: z.string(),
  number: z.number(),
  role: z.string(),
  company: z.string(),
  stage: StageId,
})
export type DuplicateJob = z.infer<typeof DuplicateJob>

/** `POST /api/apply/capture`'s answer, parsed before the form trusts it. */
const Capture = z.discriminatedUnion("status", [
  z.object({ status: z.literal("duplicate"), job: DuplicateJob }),
  z.object({ status: z.literal("needs_text") }),
  z.object({
    status: z.literal("filled"),
    fields: z.object({
      role: z.string().nullable(),
      company: z.string().nullable(),
      deadline: LocalDate.nullable(),
    }),
  }),
])
type Capture = z.infer<typeof Capture>

/** A 429 from capture: the Weekly limit stopped it, or too many reads in a row. */
const CaptureLimit = z.discriminatedUnion("code", [
  z.object({
    code: z.literal("limit_reached"),
    resetsAt: Instant,
    reached: z.boolean().default(false),
  }),
  z.object({ code: z.literal("rate_limited") }),
])
type CaptureLimit = z.infer<typeof CaptureLimit>

/** How the board answers Add job. */
export type AddOutcome =
  | { readonly kind: "added" }
  | { readonly kind: "duplicate"; readonly jobId: string }
  | { readonly kind: "failed" }

type Fields = { role: string; company: string; deadline: string }
type Reading = "idle" | "reading" | "read" | "needs_text"

const EMPTY: Fields = { role: "", company: "", deadline: "" }

/** One token with a scheme or a dotted host, such as `lumiere.vn/careers/x`. Anything else is the job text. */
const looksLikeLink = (text: string) => {
  const t = text.trim()
  return (
    Boolean(t) && !/\s/.test(t) && (/^https?:\/\//i.test(t) || /^[^/.]+(\.[^/.]+)+(\/|$)/.test(t))
  )
}

async function requestCapture(
  personId: string,
  body: { link?: string; text?: string },
): Promise<Capture | CaptureLimit | null> {
  try {
    const res = await personFetch(personId, "/api/apply/capture", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ captureId: crypto.randomUUID(), ...body }),
    })
    if (res.status === 429) return CaptureLimit.safeParse(await res.json()).data ?? null
    if (!res.ok) return null
    const parsed = Capture.safeParse(await res.json())
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/**
 * W5.1's Add a job box, which opens into W5.2's form. A link fills the fields when the server
 * can read it; when it cannot, "Paste the job text" opens in place and the text fills them.
 * W5.10 shows a link already on the board, and W5.11 blocks Add job until there is a role.
 */
export function AddJob({
  personId,
  open,
  onOpen,
  onClose,
  onAdd,
  onOpenJob,
  findJob,
}: {
  personId: string
  open: boolean
  onOpen: () => void
  onClose: () => void
  onAdd: (input: JobDraft) => Promise<AddOutcome>
  onOpenJob: (jobId: string, stage: StageId) => void
  /** A job on the board by id, for W5.10 when Add job itself finds the duplicate. */
  findJob: (jobId: string) => DuplicateJob | null
}) {
  if (!open) {
    return (
      <div className="rounded-14 border border-line bg-card px-6 py-5">
        <Button variant="dark" size="md" className="mx-auto flex max-sm:h-11" onClick={onOpen}>
          {ADD_JOB.open}
          <kbd className="ml-1 inline-flex size-5 max-sm:hidden items-center justify-center rounded-4 border border-white/40 font-sans text-11">
            N
          </kbd>
        </Button>
      </div>
    )
  }
  return (
    <AddJobForm
      personId={personId}
      onClose={onClose}
      onAdd={onAdd}
      onOpenJob={onOpenJob}
      findJob={findJob}
    />
  )
}

function AddJobForm({
  personId,
  onClose,
  onAdd,
  onOpenJob,
  findJob,
}: {
  personId: string
  onClose: () => void
  onAdd: (input: JobDraft) => Promise<AddOutcome>
  onOpenJob: (jobId: string, stage: StageId) => void
  findJob: (jobId: string) => DuplicateJob | null
}) {
  const ids = useId()
  const linkRef = useRef<HTMLInputElement>(null)
  const roleRef = useRef<HTMLInputElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const [link, setLink] = useState("")
  const [text, setText] = useState<string | null>(null)
  const [fields, setFields] = useState<Fields>(EMPTY)
  const typed = useRef(new Set<keyof Fields>())
  const [reading, setReading] = useState<Reading>("idle")
  const [duplicate, setDuplicate] = useState<DuplicateJob | null>(null)
  const [roleMissing, setRoleMissing] = useState(false)
  const [deadlineBad, setDeadlineBad] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const [limitLine, setLimitLine] = useState<string | null>(null)
  const latest = useRef(0)
  const captured = useRef<string | null>(null)

  useEffect(() => linkRef.current?.focus(), [])

  const fill = (found: Extract<Capture, { status: "filled" }>["fields"]) =>
    setFields((now) => {
      const next = { ...now }
      if (found.role && !typed.current.has("role")) next.role = found.role
      if (found.company && !typed.current.has("company")) next.company = found.company
      if (found.deadline && !typed.current.has("deadline")) {
        next.deadline = formatDayMonthYear(found.deadline)
      }
      return next
    })

  const capture = async (body: { link?: string; text?: string }) => {
    const key = JSON.stringify(body)
    if (captured.current === key) return
    captured.current = key
    const run = ++latest.current
    setReading("reading")
    setLimitLine(null)
    const res = await requestCapture(personId, body)
    if (run !== latest.current) return
    if (res && "code" in res) {
      // The fields stay as they are, so the person can still type the job in.
      setLimitLine(
        res.code === "limit_reached"
          ? limitStopLine(res.resetsAt, browserZone(), res.reached)
          : ADD_JOB.tooFast,
      )
      setReading("read")
      return
    }
    if (!res) {
      setReading(body.text ? "read" : "needs_text")
      if (!body.text) setText((t) => t ?? "")
      return
    }
    if (res.status === "duplicate") {
      setDuplicate(res.job)
      setReading("idle")
      return
    }
    setDuplicate(null)
    if (res.status === "needs_text") {
      setReading("needs_text")
      setText((t) => t ?? "")
      requestAnimationFrame(() => textRef.current?.focus())
      return
    }
    fill(res.fields)
    setReading("read")
    if (!res.fields.role && !typed.current.has("role")) setRoleMissing(true)
    else if (res.fields.role) setRoleMissing(false)
  }

  const captureLink = (value: string) => {
    const trimmed = value.trim()
    if (!trimmed) return
    if (!looksLikeLink(trimmed)) {
      // A pasted post in the link field is the job text.
      setLink("")
      setText(trimmed)
      void capture({ text: trimmed })
      return
    }
    void capture(text?.trim() ? { link: trimmed, text: text.trim() } : { link: trimmed })
  }

  const pasteLink = async () => {
    try {
      const value = await navigator.clipboard.readText()
      if (!value.trim()) return linkRef.current?.focus()
      if (looksLikeLink(value)) setLink(value.trim())
      captureLink(value)
    } catch {
      linkRef.current?.focus()
    }
  }

  const clearLink = () => {
    setLink("")
    setDuplicate(null)
    captured.current = null
    latest.current += 1
    setReading("idle")
    linkRef.current?.focus()
  }

  const setField = (name: keyof Fields, value: string) => {
    typed.current.add(name)
    setFields((now) => ({ ...now, [name]: value }))
    if (name === "role" && value.trim()) setRoleMissing(false)
    if (name === "deadline") setDeadlineBad(false)
  }

  const submit = async (event?: FormEvent) => {
    event?.preventDefault()
    if (saving || duplicate) return
    const role = toNfc(fields.role.trim())
    const deadline = fields.deadline.trim() ? parseDayMonthYear(fields.deadline) : null
    if (!role) {
      setRoleMissing(true)
      roleRef.current?.focus()
      return
    }
    if (fields.deadline.trim() && !deadline) {
      setDeadlineBad(true)
      return
    }
    setSaving(true)
    setFailed(false)
    const url = link.trim() && looksLikeLink(link) ? normalizedLink(link) : null
    const outcome = await onAdd({ role, company: toNfc(fields.company.trim()), deadline, url })
    setSaving(false)
    if (outcome.kind === "added") return onClose()
    if (outcome.kind === "duplicate") {
      const job = findJob(outcome.jobId)
      if (job) setDuplicate(job)
      return
    }
    setFailed(true)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault()
      event.stopPropagation()
      onClose()
    }
  }

  const roleError = `${ids}-role-error`
  const deadlineError = `${ids}-deadline-error`
  const status = `${ids}-status`

  return (
    <form
      aria-label={ADD_JOB.title}
      onSubmit={(e) => void submit(e)}
      onKeyDown={onKeyDown}
      className="rounded-14 border border-line bg-card p-4.5 shadow-card"
    >
      <Field label={ADD_JOB.link} htmlFor={`${ids}-link`}>
        <div className="relative">
          <Input
            ref={linkRef}
            id={`${ids}-link`}
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="https://"
            value={link}
            aria-describedby={status}
            onChange={(e) => {
              setLink(e.target.value)
              setDuplicate(null)
            }}
            onPaste={(e) => {
              const value = e.clipboardData.getData("text")
              if (!looksLikeLink(value)) {
                e.preventDefault()
                captureLink(value)
              } else {
                requestAnimationFrame(() => captureLink(value))
              }
            }}
            onBlur={() => captureLink(link)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && link.trim()) {
                e.preventDefault()
                captureLink(link)
                roleRef.current?.focus()
              }
            }}
            className="w-full pr-24"
          />
          {link ? (
            <button
              type="button"
              aria-label={ADD_JOB.clearLink}
              onClick={clearLink}
              className="absolute top-1/2 right-2 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-6 text-ink-muted hover:bg-chip hover:text-ink"
            >
              <X aria-hidden className="size-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void pasteLink()}
              className="absolute top-1/2 right-1.5 inline-flex h-7 -translate-y-1/2 items-center gap-1.5 rounded-8 bg-chip px-2.5 text-13 font-medium text-ink hover:bg-selected"
            >
              <Clipboard aria-hidden className="size-3.5" />
              {ADD_JOB.paste}
            </button>
          )}
        </div>
      </Field>

      <p id={status} aria-live="polite" className="sr-only">
        {reading === "reading"
          ? ADD_JOB.reading
          : reading === "needs_text"
            ? ADD_JOB.needsText
            : ""}
      </p>

      {limitLine && (
        <p role="status" className="mt-2 text-13 text-ink-secondary">
          {limitLine}
        </p>
      )}

      {duplicate && (
        <DuplicateNotice job={duplicate} onOpen={() => onOpenJob(duplicate.id, duplicate.stage)} />
      )}

      {text === null ? (
        <button
          type="button"
          onClick={() => {
            setText("")
            requestAnimationFrame(() => textRef.current?.focus())
          }}
          className="mt-2 inline-flex items-center gap-1.5 rounded-4 text-13 text-ink-secondary underline-offset-2 hover:text-ink hover:underline"
        >
          <FileText aria-hidden className="size-3.5" />
          {ADD_JOB.pasteText}
        </button>
      ) : (
        <Field
          label={ADD_JOB.pasteText}
          htmlFor={`${ids}-text`}
          hint={reading === "needs_text" ? ADD_JOB.needsText : undefined}
        >
          <textarea
            ref={textRef}
            id={`${ids}-text`}
            rows={4}
            value={text}
            placeholder={ADD_JOB.textPlaceholder}
            onChange={(e) => setText(e.target.value)}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData("text")
              requestAnimationFrame(() => {
                const value = (textRef.current?.value ?? pasted).trim()
                if (value)
                  void capture(link.trim() ? { link: link.trim(), text: value } : { text: value })
              })
            }}
            onBlur={() => {
              const value = text.trim()
              if (value)
                void capture(link.trim() ? { link: link.trim(), text: value } : { text: value })
            }}
            className={cx(
              "block w-full resize-y rounded-10 border border-line bg-card px-3 py-2 text-14 text-ink placeholder:text-ink-muted",
              "transition-[border-color,box-shadow] duration-150 ease-micro",
              "focus-visible:border-focus focus-visible:shadow-[0_0_0_3px_rgb(109_120_213/0.35)] focus-visible:outline-none",
            )}
          />
        </Field>
      )}

      <div
        className={cx(
          "mt-3 transition-opacity duration-150 ease-micro",
          reading === "reading" && "opacity-60",
        )}
      >
        <Field
          label={ADD_JOB.role}
          htmlFor={`${ids}-role`}
          error={roleMissing ? { id: roleError, text: ADD_JOB.roleMissing } : undefined}
        >
          <Input
            ref={roleRef}
            id={`${ids}-role`}
            autoComplete="off"
            placeholder={ADD_JOB.rolePlaceholder}
            value={fields.role}
            maxLength={200}
            aria-invalid={roleMissing || undefined}
            aria-describedby={roleMissing ? roleError : undefined}
            onChange={(e) => setField("role", e.target.value)}
            className="w-full"
          />
        </Field>
        <Field label={ADD_JOB.company} htmlFor={`${ids}-company`}>
          <Input
            id={`${ids}-company`}
            autoComplete="off"
            placeholder={ADD_JOB.companyPlaceholder}
            value={fields.company}
            maxLength={200}
            onChange={(e) => setField("company", e.target.value)}
            className="w-full"
          />
        </Field>
        <Field
          label={ADD_JOB.deadline}
          htmlFor={`${ids}-deadline`}
          error={deadlineBad ? { id: deadlineError, text: ADD_JOB.deadlineBad } : undefined}
        >
          <Input
            id={`${ids}-deadline`}
            autoComplete="off"
            inputMode="numeric"
            placeholder={t`DD/MM/YYYY`}
            value={fields.deadline}
            aria-invalid={deadlineBad || undefined}
            aria-describedby={deadlineBad ? deadlineError : undefined}
            onChange={(e) => setField("deadline", e.target.value)}
            className="w-full"
          />
        </Field>
      </div>

      {failed && (
        <p role="alert" className="mt-3 text-13 text-error">
          {ADD_JOB.failed}
        </p>
      )}

      <div className="mt-4 flex items-center justify-end gap-2">
        <Button variant="text" size="md" onClick={onClose}>
          {ADD_JOB.cancel}
        </Button>
        <Button
          type="submit"
          variant="dark"
          size="md"
          disabled={Boolean(duplicate) || saving}
          aria-disabled={roleMissing || undefined}
        >
          {ADD_JOB.submit}
          <span aria-hidden className="text-13 opacity-80">
            ↵
          </span>
        </Button>
      </div>
    </form>
  )
}

/** The link as it is stored, with `https://` added when it was pasted without a scheme. */
function normalizedLink(value: string): string | null {
  const trimmed = value.trim()
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  try {
    return new URL(withScheme).href
  } catch {
    return null
  }
}

function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
}: {
  label: string
  htmlFor: string
  hint?: string
  error?: { id: string; text: string }
  children: ReactNode
}) {
  return (
    <div className="mt-3 first:mt-0">
      <label htmlFor={htmlFor} className="mb-1.5 block text-13 text-ink-secondary">
        {label}
      </label>
      {hint && <p className="mb-1.5 text-12 text-ink-muted">{hint}</p>}
      {children}
      {error && (
        <p id={error.id} className="mt-1.5 flex items-center gap-1.5 text-13 text-ink">
          <CircleAlert aria-hidden className="size-3.5 shrink-0" />
          {error.text}
        </p>
      )}
    </div>
  )
}

/** W5.10: the job already on the board, which opens on click. */
function DuplicateNotice({ job, onOpen }: { job: DuplicateJob; onOpen: () => void }) {
  return (
    <div role="status" className="mt-3 rounded-14 bg-chip p-3">
      <p className="flex items-center gap-1.5 text-13 font-medium text-ink">
        <CircleAlert aria-hidden className="size-3.5" />
        {ADD_JOB.duplicate}
      </p>
      <button
        type="button"
        onClick={onOpen}
        className="mt-2 flex w-full items-center gap-3 rounded-10 border border-line bg-card px-3 py-2 text-left hover:bg-panel"
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-11 tracking-wide text-ink-meta uppercase">
            <span className="text-ink-muted">{job.number}</span>
            {job.company && (
              <>
                <span aria-hidden className="h-3 w-px bg-line-strong" />
                <span className="truncate">{job.company}</span>
              </>
            )}
          </span>
          <span className="block truncate text-14 font-semibold text-ink">{job.role}</span>
        </span>
        <span className="text-13 text-ink-secondary">{STAGE_LABELS[job.stage]}</span>
        <ArrowUpRight aria-hidden className="size-3.5 text-ink-secondary" />
      </button>
    </div>
  )
}
