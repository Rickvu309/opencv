import { X } from "lucide-react"
import {
  type ComponentType,
  Fragment,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import type { UserId } from "../../../domain/ids.ts"
import { type RunView, isFinished } from "../../../domain/coach/events.ts"
import { systemClock } from "../../../domain/time.ts"
import { COACH, backLine, browserZone, chatStamp } from "../../i18n/coach.ts"
import { usePersonCache, usePersonQuery } from "../../lib/person-query.ts"
import { MainPanel, PanelEmpty } from "../../shell/main-panel.tsx"
import { cx } from "../../ui/cx.ts"
import { toast } from "../../ui/toast.tsx"
import { usePapers } from "../paper/library.tsx"
import {
  type ChatItem,
  answerQuestion,
  CHATS,
  USAGE,
  chatKey,
  stopRun,
  useChat,
  useMe,
  useSendMessage,
  useUsage,
} from "./api.ts"
import { CapNotice } from "./cap-notice.tsx"
import {
  type AttachJob,
  type AttachPaper,
  Composer,
  type ComposerMode,
  type ComposerSubmit,
} from "./composer.tsx"
import { FollowUps } from "./follow-ups.tsx"
import { ChatSwitcher } from "./history-popover.tsx"
import { PersonMessage, RunReply } from "./message.tsx"
import { QuestionCards } from "./question-cards.tsx"
import { useLiveRun } from "./use-live-run.ts"

type Pending = { readonly id: string; readonly text: string }

const unfinished = (item: ChatItem) => item.run !== null && !isFinished(item.run.status)

/** W2.5, W2.6, W2.8 and W2.9: one chat, full page. */
export function CoachChat({ chatId }: { chatId: string }) {
  const chat = useChat(chatId)
  if (chat.isPending) return <MainPanel title="">{null}</MainPanel>
  if (!chat.data) {
    return (
      <MainPanel title={<ChatSwitcher title={COACH.newChat} />}>
        <PanelEmpty>{COACH.chatMissing}</PanelEmpty>
      </MainPanel>
    )
  }
  return (
    <MainPanel title={<ChatSwitcher title={chat.data.chat.title} />}>
      <ChatThread chatId={chatId} layout="page" />
    </MainPanel>
  )
}

export type OpenPaper = { readonly id: string; readonly title: string; readonly kind: string }

export type ChatThreadProps = {
  chatId: string
  /** page: the Coach section's full width. panel: the editor's and the floating panel's column. */
  layout: "page" | "panel"
  /** The Paper open in the editor. Messages carry it, and its own artifact card is left out. */
  paper?: OpenPaper
  /** Text the person picked with Ask Coach (W4.12), sent as context with the next message. */
  selection?: string | null
  onSelectionUsed?: () => void
  inputRef?: RefObject<HTMLTextAreaElement | null>
  /** The block a live run's write tool is changing on `paper`, for W4.11's decoration. */
  onWriting?: (blockId: string | null) => void
  /** What an empty chat shows above the composer, such as W4.2's ideas for a new CV. */
  empty?: ComponentType<{ onSend: (text: string) => void; disabled: boolean }>
}

type Attached =
  | { readonly kind: "paper"; readonly paper: AttachPaper }
  | { readonly kind: "job"; readonly job: AttachJob }

/** One chat's messages, replies and composer, in the Coach page or a panel. */
export function ChatThread({
  chatId,
  layout,
  paper,
  selection = null,
  onSelectionUsed,
  inputRef,
  onWriting,
  empty: Empty,
}: ChatThreadProps) {
  const me = useMe()
  const cache = usePersonCache(me.id)
  const chat = useChat(chatId)
  const usage = useUsage()
  const send = useSendMessage()
  const [text, setText] = useState("")
  const [pending, setPending] = useState<Pending[]>([])
  const [answered, setAnswered] = useState<string | null>(null)
  const [attached, setAttached] = useState<Attached[]>([])
  const ownInput = useRef<HTMLTextAreaElement>(null)
  const input = inputRef ?? ownInput
  const papers = usePapers(me.id as UserId)
  const jobs = useJobs()
  const scroller = useRef<HTMLDivElement>(null)
  const stick = useRef(true)

  const items = chat.data?.items ?? []
  const liveItem = items.findLast(unfinished) ?? null
  const liveRunId = liveItem?.run?.id ?? null
  const live = useLiveRun(liveRunId, () => {
    void cache.invalidate(chatKey(chatId))
    void cache.invalidate(USAGE)
    void cache.invalidate(CHATS)
  })
  const viewOf = (item: ChatItem): RunView | null =>
    item.run ? (item.run.id === liveRunId && live ? live : item.run.view) : null

  const known = new Set(items.map((i) => i.message.id))
  const shownPending = pending.filter((p) => !known.has(p.id))
  const liveView = liveItem ? viewOf(liveItem) : null
  const question =
    liveView?.question && liveView.question.id !== answered ? liveView.question : null
  const working = liveView?.end.kind === "working" || shownPending.length > 0
  const limit = usage.data?.reached ? usage.data : null
  const writing =
    liveView?.end.kind === "working"
      ? (liveView.steps.findLast(
          (step) => step.status === "active" && step.blockId && step.paperId === paper?.id,
        )?.blockId ?? null)
      : null
  useEffect(() => onWriting?.(writing), [writing, onWriting])
  const mode: ComposerMode = limit ? "limit" : question ? "answer" : working ? "working" : "idle"

  useLayoutEffect(() => {
    const el = scroller.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  })

  const sendMessage = async (body: string, fileIds: string[] = []) => {
    const messageId = crypto.randomUUID()
    stick.current = true
    setPending((all) => [...all, { id: messageId, text: body }])
    const drop = () => setPending((all) => all.filter((p) => p.id !== messageId))
    const addedPaper = attached.find((a) => a.kind === "paper")
    const jobNumbers = attached.flatMap((a) => (a.kind === "job" ? [a.job.number] : []))
    const paperId = addedPaper?.kind === "paper" ? addedPaper.paper.id : paper?.id
    const context =
      paperId || selection || jobNumbers.length > 0
        ? {
            ...(paperId ? { paperId } : {}),
            ...(selection ? { selection } : {}),
            ...(jobNumbers.length > 0 ? { jobNumbers } : {}),
          }
        : undefined
    try {
      const result = await send(chatId, { messageId, text: body, fileIds, context })
      setAttached([])
      onSelectionUsed?.()
      if (result.kind === "limit_reached") {
        drop()
        return false
      }
      await cache.invalidate(chatKey(chatId))
      return true
    } catch {
      drop()
      toast(COACH.sendFailed)
      return false
    }
  }

  const submit = async ({ text: body, fileIds }: ComposerSubmit) => {
    setText("")
    let taken: boolean
    if (question && liveRunId) {
      taken = (await answerQuestion(liveRunId, question.id, body)).ok
      if (taken) setAnswered(question.id)
      else toast(COACH.sendFailed)
    } else {
      taken = await sendMessage(body, fileIds)
    }
    if (!taken) setText(body)
    return taken
  }

  const answer = async (label: string) => {
    if (!question || !liveRunId) return
    setAnswered(question.id)
    if (!(await answerQuestion(liveRunId, question.id, label)).ok) {
      setAnswered(null)
      toast(COACH.sendFailed)
    }
  }

  const last = items.at(-1)
  const page = layout === "page"
  const column = page ? "mx-auto w-[720px] max-w-full" : "w-full"
  const chips = [
    ...(selection
      ? [
          {
            key: "selection",
            label: `${COACH.selection}: “${clip(selection)}”`,
            remove: () => onSelectionUsed?.(),
          },
        ]
      : []),
    ...attached.map((a) =>
      a.kind === "paper"
        ? {
            key: a.paper.id,
            label: a.paper.title,
            remove: () => setAttached((all) => all.filter((x) => x !== a)),
          }
        : {
            key: `job-${a.job.number}`,
            label: a.job.label,
            remove: () => setAttached((all) => all.filter((x) => x !== a)),
          },
    ),
  ]
  return (
    <div className="flex h-full flex-col">
      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
        }}
        className={cx("min-h-0 flex-1 overflow-y-auto", page ? "px-6" : "px-4")}
      >
        <div className={cx(column, "flex flex-col gap-5 pb-10", page ? "pt-7" : "pt-4")}>
          {page && chat.data && (
            <p className="text-center text-13 text-ink-muted">
              {chatStamp(chat.data.chat.createdAt, systemClock().now, browserZone())}
            </p>
          )}
          {items.map((item) => {
            const view = viewOf(item)
            const isLast = item === last && shownPending.length === 0
            return (
              <Fragment key={item.message.id}>
                <PersonMessage message={item.message} />
                {view && (
                  <RunReply
                    view={view}
                    runId={item.run?.id}
                    paperId={paper?.id}
                    startedAt={item.message.createdAt}
                  >
                    {isLast && question && (
                      <>
                        {!view.text.includes(question.prompt) && (
                          <p className="text-15 leading-[1.6] text-ink">{question.prompt}</p>
                        )}
                        <QuestionCards
                          key={question.id}
                          prompt={question.prompt}
                          options={question.options}
                          allowOther={question.allowOther}
                          onAnswer={(label) => void answer(label)}
                          onSomethingElse={() => input.current?.focus()}
                        />
                      </>
                    )}
                    {isLast && view.end.kind === "done" && (
                      <div className="pt-3">
                        <FollowUps
                          prompts={view.followUps}
                          disabled={mode === "limit"}
                          onSend={(prompt) => void sendMessage(prompt)}
                        />
                      </div>
                    )}
                  </RunReply>
                )}
              </Fragment>
            )
          })}
          {shownPending.map((p) => (
            <PersonMessage key={p.id} message={{ text: p.text, files: [] }} />
          ))}
        </div>
      </div>
      <div className={cx("shrink-0 pb-4", page ? "px-6" : "px-3")}>
        <div className={column}>
          {Empty && !chat.isPending && items.length === 0 && shownPending.length === 0 && (
            <Empty onSend={(prompt) => void sendMessage(prompt)} disabled={mode === "limit"} />
          )}
          <Composer
            text={text}
            onText={setText}
            onSubmit={submit}
            onStop={() => liveRunId && void stopRun(liveRunId)}
            mode={mode}
            placeholder={COACH.placeholderReply}
            inputRef={input}
            backLine={limit ? backLine(limit.resetsAt, browserZone()) : undefined}
            notice={
              limit && <CapNotice resetsAt={limit.resetsAt} upgrade={limit.plan === "free"} />
            }
            chips={
              chips.length > 0 && (
                <ul className="flex flex-wrap gap-1.5" aria-label="Context">
                  {chips.map((chip) => (
                    <li key={chip.key}>
                      <span className="inline-flex h-7 max-w-64 items-center gap-1 rounded-full border border-line bg-field pr-1 pl-2.5 text-13 text-ink-secondary">
                        <span className="truncate">{chip.label}</span>
                        <button
                          type="button"
                          aria-label={COACH.removeContext(chip.label)}
                          onClick={chip.remove}
                          className="flex size-5 items-center justify-center rounded-full text-ink-muted hover:bg-chip hover:text-ink"
                        >
                          <X aria-hidden size={12} strokeWidth={1.75} />
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              )
            }
            attach={{
              papers: papers.data ?? [],
              jobs: jobs.data ?? [],
              chosen: attached.flatMap((a) => (a.kind === "paper" ? [a.paper.id] : [])),
              onPaper: (p) =>
                setAttached((all) => [
                  ...all.filter((a) => a.kind !== "paper"),
                  { kind: "paper", paper: p },
                ]),
              onJob: (job) =>
                setAttached((all) =>
                  all.some((a) => a.kind === "job" && a.job.number === job.number)
                    ? all
                    : [...all, { kind: "job", job }],
                ),
            }}
          />
        </div>
      </div>
    </div>
  )
}

const clip = (text: string) => (text.length > 40 ? `${text.slice(0, 39).trimEnd()}…` : text)

type BoardJobs = { cards: { number: number; company: string; role: string | null }[] }

/** The person's jobs for "Add a job from Apply", by board number. */
function useJobs() {
  const me = useMe()
  return usePersonQuery(
    me.id,
    ["coach", "jobs"],
    async (request): Promise<AttachJob[]> => {
      const res = await request("/api/reads/board.read", { method: "POST", body: "{}" })
      if (!res.ok) return []
      const board = (await res.json()) as BoardJobs
      return board.cards.map((c) => ({
        number: c.number,
        label: `${c.number}  ${c.role ? `${c.role}, ` : ""}${c.company}`,
      }))
    },
    { staleTime: 30_000 },
  )
}
