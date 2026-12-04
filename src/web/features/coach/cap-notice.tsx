import { Link } from "@tanstack/react-router"
import { Hourglass } from "lucide-react"
import type { Instant } from "../../../domain/time.ts"
import { COACH, browserZone, resetsLine } from "../../i18n/coach.ts"

/** W2.6: the Weekly limit notice on top of the disabled composer. */
export function CapNotice({ resetsAt, upgrade }: { resetsAt: Instant; upgrade: boolean }) {
  return (
    <div
      role="status"
      className="flex items-center gap-3 border-b border-line bg-field py-3 pr-3 pl-4"
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-8 border border-line bg-card text-ink-secondary">
        <Hourglass aria-hidden size={14} strokeWidth={1.5} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-13 font-semibold text-ink">{COACH.capHeadline}</span>
        <span className="text-13 text-ink-secondary">{resetsLine(resetsAt, browserZone())}</span>
      </span>
      {upgrade && (
        <Link
          to="/settings/$section"
          params={{ section: "billing" }}
          className="inline-flex h-8 shrink-0 items-center rounded-8 bg-linear-to-r from-accent-from via-accent-via to-accent-to px-3.5 text-13 font-semibold text-action shadow-accent transition-[filter,transform] duration-150 ease-micro hover:brightness-[0.98] active:scale-[0.97] motion-reduce:active:scale-100"
        >
          {COACH.upgrade}
        </Link>
      )}
    </div>
  )
}
