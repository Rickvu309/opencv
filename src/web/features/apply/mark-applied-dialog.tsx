import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { Select as BaseSelect } from "@base-ui/react/select"
import { Calendar, Check, ChevronDown, FileText } from "lucide-react"
import { useState } from "react"
import type { BoardCard } from "../../../domain/apply/job.ts"
import type { UserId } from "../../../domain/ids.ts"
import { type LocalDate, LocalDate as LocalDateSchema } from "../../../domain/time.ts"
import { monthDay, weekdayDate } from "../../i18n/apply.ts"
import { Button } from "../../ui/button.tsx"
import {
  Dialog,
  DialogActions,
  DialogClose,
  DialogDescription,
  DialogPopup,
  DialogTitle,
} from "../../ui/dialog.tsx"
import { usePapers } from "../paper/library.tsx"
import { TONES } from "./tones.ts"

export type Application = { readonly appliedOn: LocalDate; readonly sentPaperId: string | null }

const NO_CV = "none"

/**
 * W5.18. A first move to Applied asks which CV went out and when. The card waits in Applied
 * as a draft until Mark as applied, and Cancel or Escape returns it.
 */
export function MarkAppliedDialog({
  userId,
  card,
  today,
  onConfirm,
  onCancel,
}: {
  userId: UserId
  card: BoardCard | null
  today: LocalDate
  onConfirm: (card: BoardCard, application: Application) => void
  onCancel: () => void
}) {
  return (
    <Dialog open={card !== null} onOpenChange={(open) => !open && onCancel()}>
      <DialogPopup className="w-110 p-5.5">
        {card && (
          <ApplicationForm
            key={card.id}
            userId={userId}
            card={card}
            today={today}
            onConfirm={onConfirm}
          />
        )}
      </DialogPopup>
    </Dialog>
  )
}

function ApplicationForm({
  userId,
  card,
  today,
  onConfirm,
}: {
  userId: UserId
  card: BoardCard
  today: LocalDate
  onConfirm: (card: BoardCard, application: Application) => void
}) {
  const cvs = (usePapers(userId).data ?? []).filter((p) => p.kind === "cv")
  const linked = cvs.some((cv) => cv.id === card.cvPaperId) ? card.cvPaperId : null
  // Until the person picks, the default follows the Papers query as it loads.
  const [picked, setPicked] = useState<string | null>(null)
  const cvId = picked ?? linked ?? cvs[0]?.id ?? NO_CV
  const [appliedOn, setAppliedOn] = useState<LocalDate>(today)
  const chosen = cvs.find((cv) => cv.id === cvId) ?? null

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        onConfirm(card, { appliedOn, sentPaperId: chosen?.id ?? null })
      }}
    >
      <DialogTitle className="flex items-center gap-2 text-18">
        <span aria-hidden className={`size-2 rounded-full ${TONES.blue.dot}`} />
        <Trans>Applied to {card.company}?</Trans>
      </DialogTitle>
      <DialogDescription className="mt-1.5">
        <Trans>We keep a copy of the CV you sent, so later edits don’t change it.</Trans>
      </DialogDescription>

      <p id="sent-cv-label" className="mt-5 text-13 font-medium text-ink-secondary">
        <Trans>CV you sent</Trans>
      </p>
      <BaseSelect.Root
        value={chosen ? cvId : NO_CV}
        onValueChange={(next) => setPicked(next ?? NO_CV)}
      >
        <BaseSelect.Trigger
          aria-labelledby="sent-cv-label"
          className="mt-1.5 flex h-12 w-full items-center gap-2.5 rounded-10 border border-line bg-card pr-3 pl-2 text-left hover:bg-panel data-popup-open:bg-panel"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-6 border border-line text-ink-secondary">
            <FileText aria-hidden className="size-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-14 text-ink">{chosen?.title ?? t`No CV`}</span>
            {chosen && chosen.id === card.cvPaperId && (
              <span className="block text-12 text-ink-muted">
                <Trans>Tailored for this job</Trans>
              </span>
            )}
          </span>
          <ChevronDown aria-hidden className="size-4 text-ink-muted" />
        </BaseSelect.Trigger>
        <BaseSelect.Portal>
          <BaseSelect.Positioner sideOffset={6} alignItemWithTrigger={false} className="z-50">
            <BaseSelect.Popup className="max-h-72 min-w-(--anchor-width) overflow-y-auto rounded-10 border border-line bg-card p-1 shadow-menu outline-none">
              {[
                ...cvs.map((cv) => ({ value: cv.id, label: cv.title })),
                { value: NO_CV, label: t`No CV` },
              ].map((option) => (
                <BaseSelect.Item
                  key={option.value}
                  value={option.value}
                  className="flex h-8 cursor-default items-center gap-2 rounded-6 px-2 text-13 text-ink outline-none select-none data-highlighted:bg-chip"
                >
                  <BaseSelect.ItemText className="flex-1 truncate">
                    {option.label}
                  </BaseSelect.ItemText>
                  <BaseSelect.ItemIndicator className="flex">
                    <Check aria-hidden className="size-4 text-ink-secondary" />
                  </BaseSelect.ItemIndicator>
                </BaseSelect.Item>
              ))}
            </BaseSelect.Popup>
          </BaseSelect.Positioner>
        </BaseSelect.Portal>
      </BaseSelect.Root>

      <label htmlFor="applied-on" className="mt-4 block text-13 font-medium text-ink-secondary">
        <Trans>Applied on</Trans>
      </label>
      <div className="relative mt-1.5 flex h-10 items-center rounded-10 border border-line bg-card px-3 text-14 text-ink focus-within:border-line-strong">
        <span aria-hidden className="flex-1">
          {appliedOn === today
            ? t`Today, ${monthDay(appliedOn, today)}`
            : weekdayDate(appliedOn, today)}
        </span>
        <Calendar aria-hidden className="size-4 text-ink-muted" />
        {/* The native picker sits over the drawn field, so typing and the calendar both work. */}
        <input
          id="applied-on"
          type="date"
          required
          max={today}
          value={appliedOn}
          onChange={(event) => {
            const parsed = LocalDateSchema.safeParse(event.target.value)
            if (parsed.success) setAppliedOn(parsed.data)
          }}
          onClick={(event) => event.currentTarget.showPicker?.()}
          className="absolute inset-0 cursor-pointer opacity-0"
        />
      </div>

      <DialogActions>
        <DialogClose render={<Button variant="outline" />}>
          <Trans>Cancel</Trans>
        </DialogClose>
        <Button variant="dark" type="submit">
          <Trans>Mark as applied</Trans>
        </Button>
      </DialogActions>
    </form>
  )
}
