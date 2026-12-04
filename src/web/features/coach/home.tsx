import { t } from "@lingui/core/macro"
import { useNavigate } from "@tanstack/react-router"
import {
  Briefcase,
  Building2,
  Calendar,
  CircleUser,
  FileText,
  Handshake,
  type LucideIcon,
  Mail,
  MessagesSquare,
  RefreshCw,
  Scale,
  Send,
  Target,
} from "lucide-react"
import { useRef, useState } from "react"
import { COACH, IDEAS, type IdeaIcon, MORE_IDEAS, backLine, browserZone } from "../../i18n/coach.ts"
import { useCompact } from "../../lib/compact.ts"
import { MainPanel } from "../../shell/main-panel.tsx"
import { cx } from "../../ui/cx.ts"
import { toast } from "../../ui/toast.tsx"
import { useSendMessage, useUsage } from "./api.ts"
import { ContextChips, useAttachments } from "./attachments.tsx"
import { CapNotice } from "./cap-notice.tsx"
import { Composer, type ComposerSubmit, useWaitNotice } from "./composer.tsx"
import { ChatSwitcher, PhoneChatActions } from "./history-popover.tsx"

const ICONS: Record<IdeaIcon, LucideIcon> = {
  "file-text": FileText,
  briefcase: Briefcase,
  "messages-square": MessagesSquare,
  mail: Mail,
  calendar: Calendar,
  handshake: Handshake,
  send: Send,
  scale: Scale,
  "circle-user": CircleUser,
  "building-2": Building2,
  target: Target,
}

const chip =
  "inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-14 font-medium whitespace-nowrap " +
  "transition-[background-color,color,transform] duration-150 ease-micro active:scale-[0.97] motion-reduce:active:scale-100"

/** W2.1 and W2.3: a new chat. */
export function CoachHome() {
  const navigate = useNavigate()
  const send = useSendMessage()
  const usage = useUsage()
  const attachments = useAttachments()
  const [text, setText] = useState("")
  const [more, setMore] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const row = useRef<HTMLDivElement>(null)
  // Kept until the server takes the message, so a retried send can't start a second chat.
  const ids = useRef<{ chatId: string; messageId: string } | null>(null)
  const limit = usage.data?.reached ? usage.data : null
  const compact = useCompact()

  const [waitNotice, showWait] = useWaitNotice()
  const submit = async ({ text: body, fileIds }: ComposerSubmit) => {
    ids.current ??= { chatId: crypto.randomUUID(), messageId: crypto.randomUUID() }
    const { chatId, messageId } = ids.current
    try {
      const context = attachments.context()
      const result = await send(chatId, { messageId, text: body, fileIds, context })
      if (result.kind === "limit_reached") return false
      if (result.kind === "too_fast") {
        showWait(result.retryAfterMs)
        return false
      }
      ids.current = null
      attachments.clear()
      setText("")
      void navigate({ to: "/coach/$chatId", params: { chatId } })
      return true
    } catch {
      toast(COACH.sendFailed)
      return false
    }
  }

  const fill = (label: string) => {
    setText(label)
    requestAnimationFrame(() => {
      const el = input.current
      el?.focus()
      el?.setSelectionRange(label.length, label.length)
    })
  }

  const toggleMore = () => {
    setMore(!more)
    row.current?.scrollTo({ left: 0 })
  }

  const ideas = more ? [...MORE_IDEAS, ...IDEAS] : IDEAS

  return (
    <MainPanel
      // Phones name the tab and keep Chats and New chat in the header.
      {...(compact
        ? { title: t`Coach`, actions: <PhoneChatActions /> }
        : { title: <ChatSwitcher title={COACH.newChat} /> })}
    >
      <div className="flex min-h-full flex-col items-center justify-center px-6 pt-10 pb-24 max-sm:px-4 max-sm:pt-6 max-sm:pb-16">
        <div className="@container flex w-[680px] max-w-full flex-col items-center gap-6">
          <h2 className="text-26 font-semibold tracking-[-0.01em] text-ink">{COACH.greeting}</h2>
          <Composer
            text={text}
            onText={setText}
            onSubmit={submit}
            inputRef={input}
            // A phone opens its keyboard for a focused field, which would cover the page on arrival.
            autoFocus={!compact}
            mode={limit ? "limit" : "idle"}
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
          />
          <div
            ref={row}
            className={cx(
              "-mt-1 w-full overflow-x-auto [mask-image:linear-gradient(to_right,black_88%,transparent)] [scrollbar-width:none]",
              // Phones run the row to the screen's edges, so a chip scrolls out under the fade.
              "max-sm:-mx-4 max-sm:w-[calc(100%+2rem)] max-sm:overscroll-x-contain max-sm:px-4",
              "@min-[600px]:overflow-x-visible @min-[600px]:[mask-image:none]",
            )}
          >
            <ul
              className="flex w-max gap-2 pe-16 @min-[600px]:w-full @min-[600px]:flex-wrap @min-[600px]:justify-center @min-[600px]:pe-0"
              aria-label={t`Ideas`}
            >
              <li>
                <button
                  type="button"
                  aria-pressed={more}
                  onClick={toggleMore}
                  className={cx(
                    chip,
                    "px-3 text-ink-muted hover:bg-chip hover:text-ink-secondary",
                    more && "bg-pressed text-ink-secondary",
                  )}
                >
                  <RefreshCw aria-hidden size={15} strokeWidth={1.5} />
                  {COACH.moreIdeas}
                </button>
              </li>
              {ideas.map((idea) => {
                const Icon = ICONS[idea.icon]
                return (
                  <li key={idea.label}>
                    <button
                      type="button"
                      disabled={Boolean(limit)}
                      onClick={() => fill(idea.label)}
                      className={cx(
                        chip,
                        "border border-line bg-card text-ink hover:bg-chip disabled:pointer-events-none disabled:text-ink-muted",
                      )}
                    >
                      <Icon
                        aria-hidden
                        size={15}
                        strokeWidth={1.5}
                        className="text-ink-secondary"
                      />
                      {idea.label}
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        </div>
      </div>
    </MainPanel>
  )
}
