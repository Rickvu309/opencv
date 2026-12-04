import { t } from "@lingui/core/macro"
import { Link } from "@tanstack/react-router"
import { ArrowUpRight } from "lucide-react"
import { browserZone, resetsLine } from "../../i18n/coach.ts"
import { SETTINGS, onPlan } from "../../i18n/settings.ts"
import { useUsage } from "../coach/api.ts"
import { Group, Row, SettingsPage } from "./page.tsx"

const COPY = SETTINGS.usage

/** W6.2. The percent is this week's ledger total over the Plan's Weekly limit, from the server. */
export function Usage() {
  const usage = useUsage()
  const data = usage.data
  return (
    <SettingsPage title={t`Usage & limits`} subtitle={data ? onPlan(data.plan) : null}>
      {data && (
        <>
          <Group label={COPY.coachUsage}>
            <div className="flex flex-col gap-3 px-5 py-4">
              <div className="flex items-baseline justify-between gap-4">
                <div className="flex flex-col gap-0.5">
                  <p className="text-13 font-medium text-ink">{COPY.thisWeek}</p>
                  <p className="text-12 text-ink-muted">
                    {resetsLine(data.resetsAt, browserZone()).replace(/\.$/u, "")}
                  </p>
                </div>
                <p className="text-13 font-medium text-ink">{COPY.used(data.percent)}</p>
              </div>
              <div
                role="progressbar"
                aria-label={COPY.thisWeek}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={data.percent}
                className="h-1.5 overflow-hidden rounded-full bg-track"
              >
                <div
                  className="h-full rounded-full bg-action transition-[width] duration-280 ease-panel motion-reduce:transition-none"
                  style={{ width: `${data.percent}%` }}
                />
              </div>
            </div>
          </Group>
          {data.plan === "free" && (
            <Group>
              <Row
                icon={<ArrowUpRight aria-hidden size={15} strokeWidth={1.5} />}
                title={COPY.needMore}
                hint={COPY.needMoreHint}
              >
                <Link
                  to="/settings/$section"
                  params={{ section: "billing" }}
                  search={{ waitlist: 1 }}
                  className="inline-flex h-8 shrink-0 items-center rounded-8 border border-line bg-card px-3 text-13 font-medium text-ink transition-colors duration-150 ease-micro hover:bg-panel"
                >
                  {SETTINGS.waitlist.join}
                </Link>
              </Row>
            </Group>
          )}
        </>
      )}
    </SettingsPage>
  )
}
