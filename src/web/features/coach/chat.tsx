import { ArrowDown } from "lucide-react"
import {
  type ComponentType,
  Fragment,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react"
import { type RunView, isFinished } from "../../../domain/coach/events.ts"
import type { WritingLength } from "../../../domain/coach/writing.ts"
import { systemClock } from "../../../domain/time.ts"
import { COACH, backLine, browserZone, chatStamp, runStopLine } from "../../i18n/coach.ts"
import { useCompact } from "../../lib/compact.ts"
import { usePersonCache } from "../../lib/person-query.ts"
import { MainPanel, PanelEmpty } from "../../shell/main-panel.tsx"
import { cx } from "../../ui/cx.ts"
import { toast } from "../../ui/toast.tsx"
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
import { ContextChips, useAttachments } from "./attachments.tsx"
import { CapNotice } from "./cap-notice.tsx"
import { Composer, type ComposerMode, type ComposerSubmit, useWaitNotice } from "./composer.tsx"
import { FollowUps } from "./follow-ups.tsx"
import { ChatSwitcher, PhoneChatActions } from "./history-popover.tsx"
import { PersonMessage, RunReply } from "./message.tsx"
import { QuestionCards } from "./question-cards.tsx"
import { useLiveRun } from "./use-live-run.ts"

type Pending = { readonly id: string; readonly text: string }

const unfinished = (item: ChatItem) => item.run !== null && !isFinished(item.run.status)

/** W2.5, W2.6, W2.8 and W2.9: one chat, full page. */
export function CoachChat({ chatId }: { chatId: string }) {
  const chat = useChat(chatId)
  const compact = useCompact()
  // Phones title the page plainly and put Chats and New chat in the header, as Coach home does.
  const header = (title: string) =>
    compact
      ? {
          title,
          actions: <PhoneChatActions current={chatId} paperId={chat.data?.chat.paperId} />,
        }
      : { title: <ChatSwitcher title={title} /> }
  if (chat.isPending) return <MainPanel title="">{null}</MainPanel>
  if (!chat.data) {
    return (
      <MainPanel {...header(COACH.newChat)}>
        <PanelEmpty>{COACH.chatMissing}</PanelEmpty>
      </MainPanel>
    )
  }
  return (
    <MainPanel {...header(chat.data.chat.title)}>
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
  /** Document writing is on: each message asks the Coach to write into `paper` at this length. */
  writing?: { readonly length: WritingLength } | null
  /** Controls at the start of the composer's bottom row, such as the Writing chip. */
  tools?: ReactNode
  /** Show the card of `paper` itself in replies, as the workspace does beside the open CV. */
  showPaperCard?: boolean
  placeholder?: string
  /** A chat with no message yet: nothing to read until the first one is sent. */
  fresh?: boolean
}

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
  writing = null,
  tools,
  showPaperCard = false,
  placeholder = COACH.placeholderReply,
  fresh = false,
}: ChatThreadProps) {
  const me = useMe()
  const cache = usePersonCache(me.id)
  const [started, setStarted] = useState(!fresh)
  const chat = useChat(chatId, started)
  const usage = useUsage()
  const send = useSendMessage()
  const [waitNotice, showWait] = useWaitNotice()
  const [text, setText] = useState("")
  const [pending, setPending] = useState<Pending[]>([])
  const [answered, setAnswered] = useState<string | null>(null)
  const attachments = useAttachments()
  const ownInput = useRef<HTMLTextAreaElement>(null)
  const input = inputRef ?? ownInput
  const scroller = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const follow = useFollowLatest(scroller, content)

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
  const limitLine = usage.data ? runStopLine(usage.data, browserZone()) : undefined
  const writingBlock =
    liveView?.end.kind === "working"
      ? (liveView.steps.findLast(
          (step) => step.status === "active" && step.blockId && step.paperId === paper?.id,
        )?.blockId ?? null)
      : null
  useEffect(() => onWriting?.(writingBlock), [writingBlock, onWriting])
  const mode: ComposerMode = limit ? "limit" : question ? "answer" : working ? "working" : "idle"

  const sendMessage = async (body: string, fileIds: string[] = []) => {
    const messageId = crypto.randomUUID()
    follow.stick()
    setPending((all) => [...all, { id: messageId, text: body }])
    const drop = () => setPending((all) => all.filter((p) => p.id !== messageId))
    const picked = attachments.context({ paperId: paper?.id, selection })
    const context =
      writing && paper ? { ...picked, paperId: picked?.paperId ?? paper.id, writing } : picked
    try {
      const result = await send(chatId, { messageId, text: body, fileIds, context })
      attachments.clear()
      onSelectionUsed?.()
      setStarted(true)
      if (result.kind === "limit_reached") {
        drop()
        return false
      }
      if (result.kind === "too_fast") {
        drop()
        showWait(result.retryAfterMs)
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

  const answer = async (label: string, optionId: string) => {
    if (!question || !liveRunId) return
    setAnswered(question.id)
    if (!(await answerQuestion(liveRunId, question.id, label, optionId)).ok) {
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
    ...attachments.chips,
  ]
  return (
    <div className="flex h-full flex-col">
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scroller}
          onScroll={follow.onScroll}
          className={cx(
            "min-h-0 flex-1 overflow-y-auto",
            page ? "px-6" : "px-4",
            "max-sm:overscroll-contain max-sm:px-4",
          )}
        >
          <div
            ref={content}
            className={cx(
              column,
              "flex flex-col gap-5 pb-10",
              page ? "pt-7" : "pt-4",
              "max-sm:pt-5 max-sm:pb-6",
            )}
          >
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
                      decisions={item.run?.decisions}
                      changed={item.run?.changed}
                      undone={item.run?.undone}
                      paperId={showPaperCard ? undefined : paper?.id}
                      startedAt={item.message.createdAt}
                      limitLine={limitLine}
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
                            onAnswer={(label, optionId) => void answer(label, optionId)}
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
        {follow.away && <JumpToLatest onJump={follow.jump} />}
      </div>
      <div className={cx("shrink-0 pb-4", page ? "px-6" : "px-3", "max-sm:px-3 max-sm:pb-2")}>
        <div className={column}>
          {Empty &&
            (!started || !chat.isPending) &&
            items.length === 0 &&
            shownPending.length === 0 && (
              <Empty onSend={(prompt) => void sendMessage(prompt)} disabled={mode === "limit"} />
            )}
          <Composer
            text={text}
            onText={setText}
            onSubmit={submit}
            onStop={() => liveRunId && void stopRun(liveRunId)}
            mode={mode}
            placeholder={placeholder}
            inputRef={input}
            backLine={limit ? backLine(limit.resetsAt, browserZone()) : undefined}
            notice={
              limit ? (
                <CapNotice resetsAt={limit.resetsAt} upgrade={limit.plan === "free"} />
              ) : (
                waitNotice
              )
            }
            chips={<ContextChips chips={chips} />}
            attach={attachments.menu}
            tools={tools}
          />
        </div>
      </div>
    </div>
  )
}

/** Within this of the end counts as at the end, so a stray pixel doesn't stop following. */
const NEAR_END = 80

/**
 * Keeps a chat at its newest message while it grows, as Coach streams or the keyboard shortens
 * the view, until the person scrolls up. A ResizeObserver sees every growth, rendered or not.
 * Only scrolling up stops following, so the smooth scroll of Jump to latest never does.
 */
function useFollowLatest(
  scroller: RefObject<HTMLDivElement | null>,
  content: RefObject<HTMLDivElement | null>,
) {
  const following = useRef(true)
  const lastTop = useRef(0)
  const [away, setAway] = useState(false)
  useEffect(() => {
    const el = scroller.current
    const inner = content.current
    if (!el || !inner) return
    const observer = new ResizeObserver(() => {
      if (following.current) el.scrollTop = el.scrollHeight
    })
    observer.observe(el)
    observer.observe(inner)
    return () => observer.disconnect()
  }, [scroller, content])
  return {
    away,
    onScroll: () => {
      const el = scroller.current
      if (!el) return
      const top = el.scrollTop
      const atEnd = el.scrollHeight - top - el.clientHeight < NEAR_END
      following.current = atEnd || (following.current && top >= lastTop.current)
      lastTop.current = top
      setAway(!following.current)
    },
    /** Follow again, as sending a message does. */
    stick: () => {
      following.current = true
    },
    jump: () => {
      const el = scroller.current
      if (!el) return
      following.current = true
      setAway(false)
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      el.scrollTo({ top: el.scrollHeight, behavior: reduce ? "instant" : "smooth" })
    },
  }
}

/**
 * Phones: shown while the person is scrolled up from the newest message. It rises in, and
 * only fades under reduced motion; it leaves at once, since the jump itself is the feedback.
 */
function JumpToLatest({ onJump }: { onJump: () => void }) {
  return (
    <button
      type="button"
      // Focus stays in the composer, so the keyboard stays up and nothing moves under the tap.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onJump}
      className={cx(
        "absolute bottom-3 left-1/2 inline-flex h-9 -translate-x-1/2 items-center gap-1.5 rounded-full border border-line bg-card px-3.5 text-14 font-medium text-ink shadow-float select-none sm:hidden",
        "after:absolute after:-inset-1 after:content-['']",
        "transition-[opacity,translate,scale] duration-(--duration-micro) ease-micro starting:translate-y-2 starting:opacity-0 motion-reduce:starting:translate-y-0",
        "active:scale-[0.96] motion-reduce:active:scale-100",
      )}
    >
      <ArrowDown aria-hidden size={15} strokeWidth={1.75} />
      {COACH.jumpToLatest}
    </button>
  )
}

const clip = (text: string) => (text.length > 40 ? `${text.slice(0, 39).trimEnd()}…` : text)
