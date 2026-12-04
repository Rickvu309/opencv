import { Check, SquareKanban, X } from "lucide-react"
import { useState } from "react"
import type { ProposalStatus, RunEvent } from "../../../domain/coach/events.ts"
import { COACH, stepLine } from "../../i18n/coach.ts"
import { Button } from "../../ui/button.tsx"
import { toast } from "../../ui/toast.tsx"
import { decideProposal } from "./api.ts"

type Proposal = Extract<RunEvent, { t: "proposal" }>

const DECIDED: Record<Exclude<ProposalStatus, "open">, string> = {
  approved: COACH.proposalApproved,
  denied: COACH.proposalDenied,
  stale: COACH.proposalStale,
  expired: COACH.proposalExpired,
}

/**
 * A move the Coach asked to make (a `confirm` command). Nothing is written until the person
 * approves. Approve applies it to the job as the Coach saw it, so a job moved since refuses.
 */
export function ProposalCard({
  proposal,
  status: stored,
  closed = false,
  onDecided,
}: {
  proposal: Proposal
  status: ProposalStatus
  /** The person undid this run's changes: a waiting card closes, an approved move reads undone. */
  closed?: boolean
  onDecided?: (status: ProposalStatus) => void
}) {
  const [decided, setStatus] = useState(stored)
  const status = closed && decided === "open" ? "expired" : decided
  const undone = closed && status === "approved"
  const [busy, setBusy] = useState(false)
  const decide = async (decision: "approve" | "deny") => {
    setBusy(true)
    const next = await decideProposal(proposal.proposalId, decision).catch(() => null)
    setBusy(false)
    if (!next) {
      toast(COACH.proposalFailed)
      return
    }
    setStatus(next)
    onDecided?.(next)
  }
  const open = status === "open"
  return (
    <div className="flex items-center gap-3.5 rounded-14 border border-line bg-card py-3 pr-3 pl-3.5 shadow-card max-sm:flex-wrap max-sm:gap-y-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-8 border border-line bg-field text-ink-secondary">
        <SquareKanban aria-hidden size={15} strokeWidth={1.5} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-15 font-medium text-ink max-sm:whitespace-normal max-sm:wrap-break-word">
          {proposal.copy ? stepLine(proposal.copy).label : proposal.summary}
        </span>
        <span
          aria-live="polite"
          className="truncate text-13 text-ink-muted max-sm:whitespace-normal"
        >
          {open ? COACH.proposalWaiting : undone ? COACH.proposalUndone : DECIDED[status]}
        </span>
      </span>
      {open && (
        <span className="flex shrink-0 items-center gap-1.5 max-sm:basis-full">
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void decide("deny")}
            className={phoneButton}
          >
            <X aria-hidden className="size-3.5" />
            {COACH.deny}
          </Button>
          <Button
            size="sm"
            variant="dark"
            disabled={busy}
            onClick={() => void decide("approve")}
            className={phoneButton}
          >
            <Check aria-hidden className="size-3.5" />
            {COACH.approve}
          </Button>
        </span>
      )}
    </div>
  )
}

/** Half the card each on a phone, tall enough for a thumb. */
const phoneButton = "max-sm:h-10 max-sm:flex-1 max-sm:text-14"
