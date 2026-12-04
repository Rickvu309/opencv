import type { JobActivity } from "../../../domain/apply/activity.ts"
import { type Clock, localDateOf } from "../../../domain/time.ts"
import { JOB_PAGE, activityLine, monthDay, relativeDay } from "../../i18n/apply.ts"

/**
 * The job's activity from its receipts, newest first (W5.12, W5.17). A job with nothing but
 * its save shows one quiet line instead, as W5.4 draws it.
 */
export function Activity({ activity, clock }: { activity: readonly JobActivity[]; clock: Clock }) {
  const day = (entry: JobActivity) => localDateOf(entry.at, clock.zone)
  const [only] = activity
  if (activity.length === 1 && only?.kind === "saved") {
    return (
      <p className="mt-6 text-13 text-ink-muted">
        {activityLine(only)} {relativeDay(day(only), clock.today)}
      </p>
    )
  }
  return (
    <section aria-labelledby="job-activity" className="mt-6">
      <h2 id="job-activity" className="text-14 font-semibold text-ink">
        {JOB_PAGE.activity}
      </h2>
      <ul className="mt-2">
        {activity.map((entry) => (
          <li key={`${entry.kind}-${entry.at}`} className="flex h-7.5 items-center gap-2.5 text-13">
            <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-line-strong" />
            <span className="flex-1 text-ink-secondary">{activityLine(entry)}</span>
            <time dateTime={entry.at} className="text-ink-muted tabular-nums">
              {monthDay(day(entry), clock.today)}
            </time>
          </li>
        ))}
      </ul>
    </section>
  )
}
