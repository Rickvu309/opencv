import { Link } from "@tanstack/react-router"
import { History, MessageCircle } from "lucide-react"
import { IconButton } from "../ui/button.tsx"
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover.tsx"

/**
 * Section 0's bottom bar. Recent-chat buttons and the floating Coach panel arrive with
 * the Coach screens; until then Coach opens the Coach section.
 */
export function BottomBar() {
  return (
    <footer className="flex h-10 shrink-0 items-center justify-end gap-1">
      <Link
        to="/coach"
        className="inline-flex h-7 items-center gap-1.5 rounded-6 px-2 text-13 font-medium text-ink-secondary transition-colors duration-150 ease-micro hover:bg-selected/60 hover:text-ink aria-[current=page]:bg-selected aria-[current=page]:text-ink"
      >
        <MessageCircle size={16} strokeWidth={1.5} aria-hidden />
        Coach
      </Link>
      <Popover>
        <PopoverTrigger
          render={<IconButton label="Chats" icon={<History size={16} strokeWidth={1.5} />} />}
        />
        <PopoverPopup side="top" align="end" className="w-56 text-13 text-ink-muted">
          No chats yet.
        </PopoverPopup>
      </Popover>
    </footer>
  )
}
