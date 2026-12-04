import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { Clock3, X } from "lucide-react"
import { QUIET_MOVES_DETAIL, quietMovesTitle } from "../../i18n/apply.ts"
import { Button, IconButton } from "../../ui/button.tsx"

/** W5.19: the quiet sweep moved jobs the person has not seen yet. */
export function QuietMovesBanner({
  count,
  onSee,
  onDismiss,
}: {
  count: number
  onSee: () => void
  onDismiss: () => void
}) {
  return (
    <div
      role="status"
      className="flex min-h-11 items-center gap-2 border-b border-rule bg-chip/60 py-1.5 pr-3 pl-4.5 text-13"
    >
      <Clock3 aria-hidden className="size-3.5 shrink-0 text-ink-secondary" />
      <p className="min-w-0 flex-1 truncate">
        <span className="font-medium text-ink">{quietMovesTitle(count)}</span>
        <span className="ml-2.5 text-ink-muted">{QUIET_MOVES_DETAIL}</span>
      </p>
      <Button size="sm" onClick={onSee}>
        <Trans>See them</Trans>
      </Button>
      <IconButton label={t`Dismiss`} icon={<X className="size-3.5" />} onClick={onDismiss} />
    </div>
  )
}
