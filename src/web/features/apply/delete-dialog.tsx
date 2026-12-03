import { Trans } from "@lingui/react/macro"
import type { BoardCard } from "../../../domain/apply/job.ts"
import { Button } from "../../ui/button.tsx"
import {
  Dialog,
  DialogActions,
  DialogClose,
  DialogDescription,
  DialogPopup,
  DialogTitle,
} from "../../ui/dialog.tsx"

/** W5.14. Deleting a job has no undo toast, so the dialog says what goes and what stays. */
export function DeleteJobDialog({
  card,
  onOpenChange,
  onConfirm,
}: {
  card: BoardCard | null
  onOpenChange: (open: boolean) => void
  onConfirm: (card: BoardCard) => void
}) {
  return (
    <Dialog open={card !== null} onOpenChange={onOpenChange}>
      <DialogPopup className="w-[420px] p-5.5">
        <DialogTitle className="text-18">
          <Trans>Delete this job?</Trans>
        </DialogTitle>
        {card && (
          <DialogDescription className="mt-1.5">
            <Trans>
              {card.role} at {card.company}, its steps and notes will be gone. Your CV stays in
              Paper.
            </Trans>
          </DialogDescription>
        )}
        <DialogActions>
          <DialogClose render={<Button variant="outline" />}>
            <Trans>Cancel</Trans>
          </DialogClose>
          <Button
            variant="dark"
            onClick={() => {
              if (card) onConfirm(card)
              onOpenChange(false)
            }}
          >
            <Trans>Delete job</Trans>
          </Button>
        </DialogActions>
      </DialogPopup>
    </Dialog>
  )
}
