import { Link } from "@tanstack/react-router"
import { ArrowRight } from "lucide-react"
import { COACH, browserZone, resetsLine } from "../../../i18n/coach.ts"
import { Popover, PopoverPopup, PopoverTrigger } from "../../../ui/popover.tsx"
import { useUsage } from "../../coach/api.ts"

/** The ring in the panel header: how much of this week's Coach is used. */
function Ring({ percent }: { percent: number }) {
  const r = 6
  const c = 2 * Math.PI * r
  return (
    <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" className="-rotate-90">
      <circle cx="8" cy="8" r={r} fill="none" strokeWidth="2" className="stroke-line-strong" />
      <circle
        cx="8"
        cy="8"
        r={r}
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray={`${(Math.min(percent, 100) / 100) * c} ${c}`}
        className="stroke-ink"
      />
    </svg>
  )
}

/** W4.14: Weekly usage, the bar, when it resets and a link to Usage in Settings. */
export function UsagePopover() {
  const usage = useUsage()
  const percent = usage.data?.percent ?? 0
  return (
    <Popover>
      <PopoverTrigger
        aria-label={`${COACH.weeklyUsage} ${percent}%`}
        className="flex size-7 items-center justify-center rounded-6 bg-chip transition-colors duration-150 ease-micro hover:bg-selected"
      >
        <Ring percent={percent} />
      </PopoverTrigger>
      <PopoverPopup align="end" className="w-[228px] p-3">
        <div className="flex items-center justify-between text-13 font-medium text-ink">
          <span>{COACH.weeklyUsage}</span>
          <span>{percent}%</span>
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-chip">
          <div
            className="h-full rounded-full bg-ink"
            style={{ width: `${Math.min(percent, 100)}%` }}
          />
        </div>
        <div className="mt-2.5 flex items-center justify-between text-12 text-ink-muted">
          <span>
            {usage.data ? resetsLine(usage.data.resetsAt, browserZone()).replace(/\.$/u, "") : ""}
          </span>
          <Link
            to="/settings/$section"
            params={{ section: "usage" }}
            className="inline-flex items-center gap-0.5 font-medium text-ink"
          >
            {COACH.seeAll}
            <ArrowRight aria-hidden size={12} strokeWidth={1.75} />
          </Link>
        </div>
      </PopoverPopup>
    </Popover>
  )
}
