import { Link } from "@tanstack/react-router"
import { History, MessageCircle } from "lucide-react"
import { jobPath, usePinnedJobs } from "../features/apply/card-menu.tsx"
import { IconButton } from "../ui/button.tsx"
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover.tsx"

/**
 * Section 0's bottom bar. Jobs pinned from the card menu sit where the recent-chat buttons
 * will. Recent chats and the floating Coach panel arrive with the Coach screens; until then
 * Coach opens the Coach section.
 */
export function BottomBar() {
  const pinned = usePinnedJobs()
  return (
    <footer className="flex h-10 shrink-0 items-center justify-end gap-1">
      {pinned.map((job) => (
        <a
          key={job.id}
          href={jobPath(job)}
          className="inline-flex h-7 max-w-56 items-center truncate rounded-6 px-2 text-13 text-ink-secondary transition-colors duration-150 ease-micro hover:bg-selected/60 hover:text-ink"
        >
          <span className="truncate">
            {job.role} at {job.company}
          </span>
        </a>
      ))}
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
