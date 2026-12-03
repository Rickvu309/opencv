import { Link, useNavigate } from "@tanstack/react-router"
import { ChevronDown, Search, SquarePen } from "lucide-react"
import { type ReactElement, useRef, useState } from "react"
import { useHotkeys } from "react-hotkeys-hook"
import { type Instant, type Zone, systemClock } from "../../../domain/time.ts"
import {
  CHAT_GROUPS,
  CHAT_GROUP_LABELS,
  COACH,
  type ChatGroup,
  browserZone,
  chatGroup,
  chatTime,
} from "../../i18n/coach.ts"
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover.tsx"
import { type ChatSummary, useChats } from "./api.ts"

export type ChatRow = ChatSummary & { readonly time: string }

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()

/** W2.2's groups, in order, empty ones dropped. Dates are read in `zone`. */
export function groupChats(
  chats: readonly ChatSummary[],
  now: Instant,
  zone: Zone,
  query = "",
): { group: ChatGroup; chats: ChatRow[] }[] {
  const q = fold(query.trim())
  const groups = new Map<ChatGroup, ChatRow[]>(CHAT_GROUPS.map((g) => [g, []]))
  for (const chat of chats) {
    if (q && !fold(chat.title).includes(q)) continue
    groups
      .get(chatGroup(chat.updatedAt, now, zone))
      ?.push({ ...chat, time: chatTime(chat.updatedAt, now, zone) })
  }
  return CHAT_GROUPS.flatMap((group) => {
    const rows = groups.get(group) ?? []
    return rows.length ? [{ group, chats: rows }] : []
  })
}

const row =
  "flex h-8 items-center gap-2.5 rounded-6 px-2.5 text-14 text-ink outline-none " +
  "transition-colors duration-150 ease-micro hover:bg-chip focus-visible:bg-chip"

export function HistoryList({
  chats,
  now,
  zone,
  query,
  onPick,
}: {
  chats: readonly ChatSummary[]
  now: Instant
  zone: Zone
  query: string
  onPick: () => void
}) {
  const groups = groupChats(chats, now, zone, query)
  if (groups.length === 0) {
    return (
      <p className="px-2.5 py-3 text-13 text-ink-muted">
        {chats.length ? COACH.noMatches : COACH.noChats}
      </p>
    )
  }
  return (
    <div className="flex flex-col">
      {groups.map(({ group, chats: rows }) => (
        <section key={group} aria-label={CHAT_GROUP_LABELS[group]}>
          <h3 className="px-2.5 pt-2.5 pb-1 text-12 font-medium text-ink-muted">
            {CHAT_GROUP_LABELS[group]}
          </h3>
          <ul>
            {rows.map((chat) => (
              <li key={chat.id}>
                <Link
                  to="/coach/$chatId"
                  params={{ chatId: chat.id }}
                  onClick={onPick}
                  className={row}
                >
                  <span className="min-w-0 flex-1 truncate">{chat.title}</span>
                  <span className="shrink-0 text-12 text-ink-muted tabular-nums">{chat.time}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

/** W2.2: Chats, opened from the header switcher or the bottom bar. */
export function HistoryPopover({
  trigger,
  side = "bottom",
  align = "start",
}: {
  trigger: ReactElement
  side?: "top" | "bottom"
  align?: "start" | "end"
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const search = useRef<HTMLInputElement>(null)
  const chats = useChats(open)
  const navigate = useNavigate()
  const close = () => setOpen(false)

  useHotkeys(
    "mod+n",
    () => {
      close()
      void navigate({ to: "/coach" })
    },
    { enabled: open, enableOnFormTags: true, preventDefault: true },
  )

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setQuery("")
      }}
    >
      <PopoverTrigger render={trigger} />
      <PopoverPopup
        side={side}
        align={align}
        initialFocus={search}
        className="flex max-h-[min(520px,var(--available-height))] w-[340px] flex-col p-1"
      >
        <label className="flex h-9 shrink-0 items-center gap-2 border-b border-rule px-2.5">
          <Search aria-hidden size={14} strokeWidth={1.5} className="text-ink-muted" />
          <input
            ref={search}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={COACH.searchChats}
            aria-label={COACH.searchChats}
            className="min-w-0 flex-1 bg-transparent text-14 text-ink outline-none placeholder:text-ink-muted"
          />
        </label>
        <div className="min-h-0 overflow-y-auto pt-1">
          <Link to="/coach" onClick={close} className={row}>
            <SquarePen aria-hidden size={14} strokeWidth={1.5} className="text-ink-secondary" />
            <span className="flex-1">{COACH.newChat}</span>
            <kbd className="font-sans text-12 text-ink-muted">{COACH.newChatShortcut}</kbd>
          </Link>
          {chats.data && (
            <HistoryList
              chats={chats.data}
              now={systemClock().now}
              zone={browserZone()}
              query={query}
              onPick={close}
            />
          )}
        </div>
      </PopoverPopup>
    </Popover>
  )
}

/** W2.1 and W2.5's header: the chat's title with a caret, opening Chats. */
export function ChatSwitcher({ title }: { title: string }) {
  return (
    <HistoryPopover
      trigger={
        <button
          type="button"
          className="-ml-2 inline-flex h-7 max-w-full items-center gap-1.5 rounded-6 px-2 text-13 font-medium text-ink transition-colors duration-150 ease-micro hover:bg-chip data-popup-open:bg-selected"
        >
          <span className="truncate">{title}</span>
          <ChevronDown
            aria-hidden
            size={13}
            strokeWidth={1.5}
            className="shrink-0 text-ink-muted"
          />
        </button>
      }
    />
  )
}
