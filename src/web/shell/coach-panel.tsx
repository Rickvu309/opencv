import { t } from "@lingui/core/macro"
import { SquarePen, X } from "lucide-react"
import { useState, useSyncExternalStore } from "react"
import { COACH } from "../i18n/coach.ts"
import { IconButton } from "../ui/button.tsx"
import { useChats } from "../features/coach/api.ts"
import { ChatThread } from "../features/coach/chat.tsx"

let open = false
/** A chat another page opened the panel on, such as Prep with Coach (W5.12). */
let shown: string | null = null
const listeners = new Set<() => void>()
const notify = () => {
  for (const fn of listeners) fn()
}

/** Whether the floating Coach panel is open, shared by the bottom bar and the panel. */
export const coachPanel = {
  toggle: (next = !open) => {
    open = next
    notify()
  },
  show: (chatId: string) => {
    open = true
    shown = chatId
    notify()
  },
  subscribe: (fn: () => void) => {
    listeners.add(fn)
    return () => {
      listeners.delete(fn)
    }
  },
  read: () => open,
  readShown: () => shown,
}

export function useCoachPanelOpen(): boolean {
  return useSyncExternalStore(coachPanel.subscribe, coachPanel.read)
}

/**
 * W2.7: the Coach floats over any page of the app, on the latest chat, so the person can ask
 * from Apply or Paper and open what the run changed from its artifact card.
 */
export function FloatingCoachPanel() {
  const isOpen = useCoachPanelOpen()
  const chats = useChats(isOpen)
  const shownChat = useSyncExternalStore(coachPanel.subscribe, coachPanel.readShown)
  const [picked, setPicked] = useState<string | null>(null)
  const [seen, setSeen] = useState(shownChat)
  if (shownChat !== seen) {
    setSeen(shownChat)
    if (shownChat) setPicked(shownChat)
  }
  const [fresh] = useState(() => crypto.randomUUID())
  if (!isOpen) return null
  const latest = chats.data?.[0]
  const chatId = picked ?? latest?.id ?? fresh
  const title = (picked ? chats.data?.find((c) => c.id === picked) : latest)?.title
  return (
    <aside
      aria-label={t`Coach`}
      className="fixed right-[calc(1.25rem+env(safe-area-inset-right))] bottom-[calc(3rem+env(safe-area-inset-bottom))] z-30 flex h-[600px] max-h-[calc(100dvh-96px-env(safe-area-inset-bottom))] w-[400px] flex-col overflow-hidden rounded-18 border border-line bg-card shadow-menu"
    >
      <header className="flex h-12 shrink-0 items-center gap-1 pr-2 pl-4">
        <span className="min-w-0 flex-1 truncate text-13 text-ink-secondary">
          {title ?? COACH.newChat}
        </span>
        <IconButton
          label={COACH.newChat}
          icon={<SquarePen size={15} strokeWidth={1.5} />}
          onClick={() => setPicked(crypto.randomUUID())}
        />
        <IconButton
          label={COACH.closePanel}
          icon={<X size={15} strokeWidth={1.5} />}
          onClick={() => coachPanel.toggle(false)}
        />
      </header>
      <div className="min-h-0 flex-1">
        {!chats.isPending && <ChatThread key={chatId} chatId={chatId} layout="panel" />}
      </div>
    </aside>
  )
}
