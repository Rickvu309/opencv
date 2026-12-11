import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { useNavigate } from "@tanstack/react-router"
import {
  BriefcaseBusiness,
  ChevronRight,
  FileUp,
  type LucideIcon,
  PenLine,
  UserRound,
} from "lucide-react"
import { useRef, useState } from "react"
import type { UserId } from "../../../domain/ids.ts"
import { COACH, backLine, browserZone } from "../../i18n/coach.ts"
import { useCompact } from "../../lib/compact.ts"
import { usePersonCache } from "../../lib/person-query.ts"
import { useCommand } from "../../lib/use-command.ts"
import { MainPanel } from "../../shell/main-panel.tsx"
import { cx } from "../../ui/cx.ts"
import { toast } from "../../ui/toast.tsx"
import { useCvImport } from "../paper/import.tsx"
import { PAPERS } from "../paper/library.tsx"
import { type MessageContext, uploadFile, useMe, useSendMessage, useUsage } from "./api.ts"
import { ContextChips, useAttachments } from "./attachments.tsx"
import { CapNotice } from "./cap-notice.tsx"
import { Composer, type ComposerSubmit, useWaitNotice } from "./composer.tsx"
import { type CvChoice, CvPicker, WritingButton, useWritingSettings } from "./cv-tools.tsx"
import { PhoneChatActions } from "./history-popover.tsx"

type StartKey = "improve" | "scratch" | "linkedin" | "tailor"
type Start = {
  readonly key: StartKey
  readonly icon: LucideIcon
  readonly title: string
  readonly hint: string
  readonly pro?: boolean
}

/** The Dec 2026 Home: Make a great CV, four ways to start, Try chips and the composer. */
export function CoachHome() {
  const me = useMe()
  const userId = me.id as UserId
  const navigate = useNavigate()
  const cache = usePersonCache(me.id)
  const send = useSendMessage()
  const usage = useUsage()
  const attachments = useAttachments()
  const createPaper = useCommand("paper.create", { userId })
  const [text, setText] = useState("")
  const [choice, setChoice] = useState<CvChoice>({ kind: "new" })
  const [writing, setWriting] = useWritingSettings()
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const linkedIn = useRef<HTMLInputElement>(null)
  // Kept until the server takes the message, so a retried send can't start a second chat or CV.
  const ids = useRef<{ chatId: string; messageId: string; paperId?: string } | null>(null)
  const limit = usage.data?.reached ? usage.data : null
  const compact = useCompact()
  const [waitNotice, showWait] = useWaitNotice()

  /** The CV a message writes: the one passed in, the one picked, or a new one when Writing is on. */
  const paperFor = async (given?: string): Promise<string | undefined> => {
    if (given) return given
    if (choice.kind === "paper") return choice.id
    if (!writing.on) return undefined
    if (ids.current?.paperId) return ids.current.paperId
    const made = await createPaper.send({
      kind: "cv",
      title: t`New CV`,
      template: writing.template,
    })
    void cache.invalidate(PAPERS)
    return (made.result as { paperId: string }).paperId
  }

  const start = async (body: string, extra: { paperId?: string; fileIds?: string[] } = {}) => {
    const pending = (ids.current ??= {
      chatId: crypto.randomUUID(),
      messageId: crypto.randomUUID(),
    })
    setBusy(true)
    try {
      // A Paper added from the attach menu counts as the CV this message writes.
      const paperId = await paperFor(extra.paperId ?? attachments.context()?.paperId)
      pending.paperId = paperId
      const context: MessageContext = {
        ...attachments.context({ paperId }),
        ...(paperId ? { paperId } : {}),
        ...(writing.on && paperId ? { writing: { length: writing.length } } : {}),
      }
      const result = await send(pending.chatId, {
        messageId: pending.messageId,
        text: body,
        fileIds: extra.fileIds ?? [],
        context,
      })
      if (result.kind === "limit_reached") return false
      if (result.kind === "too_fast") {
        showWait(result.retryAfterMs)
        return false
      }
      ids.current = null
      attachments.clear()
      setText("")
      void navigate({ to: "/chats/$chatId", params: { chatId: pending.chatId } })
      return true
    } catch {
      toast(COACH.sendFailed)
      return false
    } finally {
      setBusy(false)
    }
  }

  const submit = ({ text: body, fileIds }: ComposerSubmit) => start(body, { fileIds })

  const cvImport = useCvImport((paperId) => void start(t`Improve my CV`, { paperId }))
  const pickerImport = useCvImport((paperId) => {
    const cards = cache.get<{ id: string; title: string }[]>(PAPERS)
    const title = cards?.find((p) => p.id === paperId)?.title ?? t`Imported CV`
    setChoice({ kind: "paper", id: paperId, title })
  })

  const fill = (prompt: string) => {
    setText(prompt)
    requestAnimationFrame(() => {
      const el = input.current
      el?.focus()
      el?.setSelectionRange(prompt.length, prompt.length)
    })
  }

  const fromLinkedIn = async (file: File) => {
    setBusy(true)
    let fileId: string
    try {
      fileId = (await uploadFile(file, () => undefined).promise).id
    } catch {
      setBusy(false)
      toast(COACH.uploadFailed(file.name))
      return
    }
    await start(t`Here is my LinkedIn profile as a PDF. Write my CV from it.`, {
      fileIds: [fileId],
    })
  }

  const starts: readonly Start[] = [
    { key: "improve", icon: FileUp, title: t`Improve my CV`, hint: t`Drop a PDF or Word file` },
    {
      key: "scratch",
      icon: PenLine,
      title: t`Start from scratch`,
      hint: t`Answer a few quick questions`,
    },
    {
      key: "linkedin",
      icon: UserRound,
      title: t`Use my LinkedIn`,
      hint: t`Upload your LinkedIn profile PDF`,
    },
    {
      key: "tailor",
      icon: BriefcaseBusiness,
      title: t`Tailor to a job`,
      hint: t`Paste the job post`,
      pro: true,
    },
  ]
  const onStart = (key: StartKey) => {
    if (key === "improve") return cvImport.pick()
    if (key === "scratch") return void start(t`Help me write my CV`)
    if (key === "linkedin") return linkedIn.current?.click()
    if (usage.data?.plan === "pro") return fill(t`Tailor my CV to this job post: `)
    toast(t`Tailor to a job is part of Pro.`, {
      action: {
        label: t`See Pro`,
        onClick: () => void navigate({ to: "/settings/$section", params: { section: "billing" } }),
      },
    })
  }
  const tries = [
    { label: t`First job CV`, prompt: t`Help me write my first CV for an entry-level job.` },
    { label: t`Career switch`, prompt: t`I'm switching careers. Help me write a CV for it.` },
    { label: t`Internship`, prompt: t`Help me write a CV for an internship.` },
  ]
  const disabled = Boolean(limit) || busy

  return (
    <MainPanel {...(compact ? { title: t`Home`, actions: <PhoneChatActions /> } : {})}>
      <div className="flex min-h-full flex-col items-center px-6 max-sm:px-4">
        <div className="flex w-[680px] max-w-full flex-col items-center pt-[150px] max-[900px]:pt-20 max-sm:pt-8">
          <h2 className="flex flex-wrap justify-center gap-x-3 text-44 font-semibold tracking-[-1.6px] text-ink max-sm:text-34 max-sm:tracking-[-1px]">
            <span>
              <Trans>Make a</Trans>
            </span>
            <span className="bg-linear-to-r from-brand-from via-brand-via to-brand-to bg-clip-text text-transparent">
              <Trans>great CV</Trans>
            </span>
          </h2>
          <ul
            aria-label={t`Ways to start`}
            className="mt-11 w-full overflow-hidden rounded-14 border border-line bg-card shadow-card max-sm:mt-7"
          >
            {starts.map((s) => {
              const Icon = s.icon
              return (
                <li key={s.key} className="border-b border-rule last:border-b-0">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onStart(s.key)}
                    className="flex h-[76px] w-full items-center gap-4 pr-5 pl-[22px] text-start transition-colors duration-150 ease-micro hover:bg-panel active:bg-chip disabled:pointer-events-none disabled:opacity-60 max-sm:h-[68px] max-sm:pl-4"
                  >
                    <Icon
                      aria-hidden
                      size={20}
                      strokeWidth={1.5}
                      className="shrink-0 text-brand-icon"
                    />
                    <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
                      <span className="text-15 font-semibold text-ink">{s.title}</span>
                      <span className="truncate text-13 text-ink-meta">{s.hint}</span>
                    </span>
                    {s.pro && (
                      <span className="inline-flex h-[22px] items-center rounded-full bg-track px-[9px] text-12 font-semibold text-ink-body">
                        <Trans>Pro</Trans>
                      </span>
                    )}
                    <ChevronRight
                      aria-hidden
                      size={16}
                      strokeWidth={1.75}
                      className="shrink-0 text-ink-muted"
                    />
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="mt-4 flex w-full flex-wrap items-center gap-2.5">
            <span className="text-13 text-ink-muted">
              <Trans>Try</Trans>
            </span>
            {tries.map((item) => (
              <button
                key={item.label}
                type="button"
                disabled={disabled}
                onClick={() => fill(item.prompt)}
                className={cx(
                  "inline-flex h-8 items-center rounded-full border border-line bg-card px-3.5 text-13 font-medium text-ink",
                  "transition-[background-color,transform] duration-150 ease-micro hover:bg-chip active:scale-[0.97] motion-reduce:active:scale-100 disabled:opacity-60",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <div className="sticky bottom-0 mt-auto w-[744px] max-w-full bg-card pt-8 pb-6 max-sm:pb-3">
          <Composer
            text={text}
            onText={setText}
            onSubmit={submit}
            inputRef={input}
            // A phone opens its keyboard for a focused field, which would cover the page on arrival.
            autoFocus={!compact}
            placeholder={t`Drop your old CV, or tell me about you`}
            mode={limit ? "limit" : busy ? "working" : "idle"}
            backLine={limit ? backLine(limit.resetsAt, browserZone()) : undefined}
            notice={
              limit ? (
                <CapNotice resetsAt={limit.resetsAt} upgrade={limit.plan === "free"} />
              ) : (
                waitNotice
              )
            }
            chips={<ContextChips chips={attachments.chips} />}
            attach={attachments.menu}
            tools={
              <>
                <CvPicker
                  choice={choice}
                  onChoose={setChoice}
                  onUpload={pickerImport.pick}
                  disabled={disabled}
                />
                <WritingButton settings={writing} onChange={setWriting} disabled={Boolean(limit)} />
              </>
            }
          />
        </div>
      </div>
      <input
        ref={linkedIn}
        type="file"
        accept=".pdf,application/pdf"
        hidden
        aria-label={t`Use my LinkedIn`}
        onChange={(e) => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ""
          if (file) void fromLinkedIn(file)
        }}
      />
      {cvImport.element}
      {pickerImport.element}
    </MainPanel>
  )
}
