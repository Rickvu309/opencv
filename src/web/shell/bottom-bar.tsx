import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { Link, useRouterState } from "@tanstack/react-router"
import { History, MessageCircle } from "lucide-react"
import { jobPath, usePinnedJobs } from "../features/apply/card-menu.tsx"
import { HistoryPopover } from "../features/coach/history-popover.tsx"
import { IconButton } from "../ui/button.tsx"
import { coachPanel, useCoachPanelOpen } from "./coach-panel.tsx"

const coachButton =
  "inline-flex h-7 items-center gap-1.5 rounded-6 px-2 text-13 font-medium text-ink-secondary transition-colors duration-150 ease-micro hover:bg-selected/60 hover:text-ink aria-[current=page]:bg-selected aria-[current=page]:text-ink aria-expanded:bg-selected aria-expanded:text-ink"

/**
 * Section 0's bottom bar. Jobs pinned from the card menu sit where the recent-chat buttons
 * will. Coach opens the floating panel (W2.7), or is the Coach section's own link there;
 * Chats opens the W2.2 history.
 */
export function BottomBar() {
  const pinned = usePinnedJobs()
  const inCoach = useRouterState({ select: (s) => s.location.pathname.startsWith("/coach") })
  const panelOpen = useCoachPanelOpen()
  return (
    <footer className="flex h-10 shrink-0 items-center justify-end gap-1">
      {pinned.map((job) => (
        <a
          key={job.id}
          href={jobPath(job)}
          className="inline-flex h-7 max-w-56 items-center truncate rounded-6 px-2 text-13 text-ink-secondary transition-colors duration-150 ease-micro hover:bg-selected/60 hover:text-ink"
        >
          <span className="truncate">
            <Trans>
              {job.role} at {job.company}
            </Trans>
          </span>
        </a>
      ))}
      {inCoach ? (
        <Link to="/coach" className={coachButton}>
          <MessageCircle size={16} strokeWidth={1.5} aria-hidden />
          <Trans>Coach</Trans>
        </Link>
      ) : (
        <button
          type="button"
          aria-expanded={panelOpen}
          onClick={() => coachPanel.toggle()}
          className={coachButton}
        >
          <MessageCircle size={16} strokeWidth={1.5} aria-hidden />
          <Trans>Coach</Trans>
        </button>
      )}
      <HistoryPopover
        side="top"
        align="end"
        trigger={<IconButton label={t`Chats`} icon={<History size={16} strokeWidth={1.5} />} />}
      />
    </footer>
  )
}
