import { t } from "@lingui/core/macro"
import { ChevronDown, History, Search } from "lucide-react"
import { useState } from "react"
import type { Instant } from "../../../../domain/time.ts"
import { dateParts, daysBetween, localDateOf, systemClock } from "../../../../domain/time.ts"
import { COACH, browserZone } from "../../../i18n/coach.ts"
import { intlTag, shortDate } from "../../../i18n/format.ts"
import { Popover, PopoverPopup, PopoverTrigger } from "../../../ui/popover.tsx"
import { useChats } from "../../coach/api.ts"

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()

/** W4.13's right column: "Now", "Yesterday" or "Nov 24". */
export function relativeDay(at: string, now: Instant = systemClock().now): string {
  const zone = browserZone()
  const ms = Date.parse(now) - Date.parse(at)
  if (ms < 120_000) return t`Now`
  const days = daysBetween(localDateOf(at as Instant, zone), localDateOf(now, zone))
  if (days <= 0) {
    return new Intl.DateTimeFormat(intlTag(), {
      hour: "numeric",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: zone,
    }).format(new Date(at))
  }
  if (days === 1) return t`Yesterday`
  return shortDate(dateParts(localDateOf(at as Instant, zone)))
}

/** W4.13: "Chats on this CV", the chats started on this Paper, with search. */
export function ChatList({
  paperId,
  kind,
  onPick,
}: {
  paperId: string
  kind: string
  onPick: (chatId: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const chats = useChats(open, paperId)
  const shown = (chats.data ?? []).filter((c) => fold(c.title).includes(fold(query.trim())))
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className="inline-flex h-7 items-center gap-1.5 rounded-6 px-1.5 text-13 text-ink-secondary transition-colors duration-150 ease-micro hover:bg-chip hover:text-ink">
        <History aria-hidden size={14} strokeWidth={1.5} />
        {kind === "letter" ? COACH.chatsOnLetter : COACH.chatsOnCv}
        <ChevronDown aria-hidden size={13} strokeWidth={1.5} />
      </PopoverTrigger>
      <PopoverPopup className="w-[300px] p-1">
        <label className="flex h-9 items-center gap-2 border-line border-b px-2.5 text-ink-muted">
          <Search aria-hidden size={14} strokeWidth={1.5} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={COACH.searchChats}
            aria-label={COACH.searchChats}
            className="w-full bg-transparent text-14 text-ink outline-none placeholder:text-ink-muted"
          />
        </label>
        <ul className="flex max-h-72 flex-col overflow-y-auto pt-1">
          {shown.map((chat) => (
            <li key={chat.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(chat.id)
                  setOpen(false)
                }}
                className="flex h-9 w-full items-center gap-3 rounded-6 px-2.5 text-left text-14 text-ink hover:bg-chip"
              >
                <span className="min-w-0 flex-1 truncate">{chat.title}</span>
                <span className="shrink-0 text-12 text-ink-muted">
                  {relativeDay(chat.updatedAt)}
                </span>
              </button>
            </li>
          ))}
          {chats.data && shown.length === 0 && (
            <li className="px-2.5 py-2 text-13 text-ink-muted">
              {query ? COACH.noMatches : COACH.noChats}
            </li>
          )}
        </ul>
      </PopoverPopup>
    </Popover>
  )
}
