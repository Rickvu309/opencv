import { t } from "@lingui/core/macro"
import { useNavigate } from "@tanstack/react-router"
import { ChevronRight } from "lucide-react"
import type { UserId } from "../../../domain/ids.ts"
import { PRO_PERKS, SETTINGS, onPlan } from "../../i18n/settings.ts"
import { Button } from "../../ui/button.tsx"
import { Group, Perk, Row, SettingsPage, useAccount } from "./page.tsx"
import { WaitlistModal } from "./waitlist-modal.tsx"

const COPY = SETTINGS.billing

/**
 * W6.3 and W6.8. Pro is waitlist-only in v1, so the Pro card says it is full, its button opens
 * W6.7, and there is no card or invoice to show. `?waitlist=1` opens W6.7 straight away, for the site's waitlist link.
 */
export function Billing({ userId, waitlistOpen }: { userId: UserId; waitlistOpen: boolean }) {
  const account = useAccount(userId)
  const navigate = useNavigate()
  const setOpen = (open: boolean) =>
    void navigate({
      to: "/settings/$section",
      params: { section: "billing" },
      search: open ? { waitlist: 1 } : {},
      replace: !open,
    })
  const data = account.data
  return (
    <SettingsPage
      title={t`Billing`}
      subtitle={data ? onPlan(data.plan) : null}
      aside={
        <a
          href="/pricing"
          className="inline-flex items-center gap-0.5 text-13 font-medium text-ink"
        >
          {COPY.allPlans}
          <ChevronRight aria-hidden size={14} strokeWidth={1.75} />
        </a>
      }
    >
      {data && (
        <>
          <Group>
            <Row
              title={data.plan === "pro" ? COPY.proPlan : COPY.freePlan}
              hint={data.plan === "pro" ? COPY.proHint : COPY.freeHint}
              className="py-4"
            />
          </Group>
          {data.plan === "free" && (
            <Group>
              {data.waitlist ? (
                <Row title={COPY.full} hint={COPY.waitingFor(data.waitlist.email)} className="py-4">
                  <span className="inline-flex h-7 shrink-0 items-center rounded-full bg-chip px-3 text-12 font-medium text-ink-secondary">
                    {COPY.onWaitlist}
                  </span>
                </Row>
              ) : (
                <div className="flex flex-col">
                  <Row title={COPY.full} hint={COPY.proPrice} className="py-4">
                    <Button variant="accent" size="sm" onClick={() => setOpen(true)}>
                      {SETTINGS.waitlist.join}
                    </Button>
                  </Row>
                  <ul className="mx-5 grid grid-cols-2 gap-x-6 gap-y-2.5 border-t-[0.5px] border-line-soft py-4">
                    {PRO_PERKS.map((perk) => (
                      <Perk key={perk}>{perk}</Perk>
                    ))}
                  </ul>
                </div>
              )}
            </Group>
          )}
          <WaitlistModal
            userId={userId}
            open={waitlistOpen && data.plan === "free" && !data.waitlist}
            email={data.email}
            onClose={() => setOpen(false)}
          />
        </>
      )}
    </SettingsPage>
  )
}
