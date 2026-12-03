import { useQueryClient } from "@tanstack/react-query"
import { Fragment, useLayoutEffect, useRef, useState } from "react"
import { type RunView, isFinished } from "../../../domain/coach/events.ts"
import { systemClock } from "../../../domain/time.ts"
import { COACH, backLine, browserZone, chatStamp } from "../../i18n/coach.ts"
import { MainPanel, PanelEmpty } from "../../shell/main-panel.tsx"
import { toast } from "../../ui/toast.tsx"
import {
  type ChatItem,
  answerQuestion,
  chatKey,
  chatsKey,
  stopRun,
  useChat,
  useMe,
  useSendMessage,
  usageKey,
  useUsage,
} from "./api.ts"
import { CapNotice } from "./cap-notice.tsx"
import { Composer, type ComposerMode, type ComposerSubmit } from "./composer.tsx"
import { FollowUps } from "./follow-ups.tsx"
import { ChatSwitcher } from "./history-popover.tsx"
import { PersonMessage, RunReply } from "./message.tsx"
import { QuestionCards } from "./question-cards.tsx"
import { useLiveRun } from "./use-live-run.ts"

type Pending = { readonly id: string; readonly text: string }

const unfinished = (item: ChatItem) => item.run !== null && !isFinished(item.run.status)

/** W2.5, W2.6, W2.8 and W2.9: one chat, full page. */
export function CoachChat({ chatId }: { chatId: string }) {
  const me = useMe()
  const client = useQueryClient()
  const chat = useChat(chatId)
  const usage = useUsage()
  const send = useSendMessage()
  const [text, setText] = useState("")
  const [pending, setPending] = useState<Pending[]>([])
  const [answered, setAnswered] = useState<string | null>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const stick = useRef(true)

  const items = chat.data?.items ?? []
  const liveItem = items.findLast(unfinished) ?? null
  const liveRunId = liveItem?.run?.id ?? null
  const live = useLiveRun(liveRunId, () => {
    void client.invalidateQueries({ queryKey: chatKey(me.id, chatId) })
    void client.invalidateQueries({ queryKey: usageKey(me.id) })
    void client.invalidateQueries({ queryKey: chatsKey(me.id) })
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
    try {
      const result = await send(chatId, { messageId, text: body, fileIds })
      if (result.kind === "limit_reached") {
        drop()
        return false
      }
      await client.invalidateQueries({ queryKey: chatKey(me.id, chatId) })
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

  if (chat.isPending) return <MainPanel title="">{null}</MainPanel>
  if (!chat.data) {
    return (
      <MainPanel title={<ChatSwitcher title={COACH.newChat} />}>
        <PanelEmpty>{COACH.chatMissing}</PanelEmpty>
      </MainPanel>
    )
  }

  const last = items.at(-1)
  return (
    <MainPanel title={<ChatSwitcher title={chat.data.chat.title} />}>
      <div className="flex h-full flex-col">
        <div
          ref={scroller}
          onScroll={(e) => {
            const el = e.currentTarget
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
          }}
          className="min-h-0 flex-1 overflow-y-auto px-6"
        >
          <div className="mx-auto flex w-[720px] max-w-full flex-col gap-5 pt-7 pb-10">
            <p className="text-center text-13 text-ink-muted">
              {chatStamp(chat.data.chat.createdAt, systemClock().now, browserZone())}
            </p>
            {items.map((item) => {
              const view = viewOf(item)
              const isLast = item === last && shownPending.length === 0
              return (
                <Fragment key={item.message.id}>
                  <PersonMessage message={item.message} />
                  {view && (
                    <RunReply view={view} startedAt={item.message.createdAt}>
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
        <div className="shrink-0 px-6 pb-4">
          <div className="mx-auto w-[720px] max-w-full">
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
            />
          </div>
        </div>
      </div>
    </MainPanel>
  )
}
