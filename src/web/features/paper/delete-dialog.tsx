import { Trans } from "@lingui/react/macro"
import { Button } from "../../ui/button.tsx"
import {
  Dialog,
  DialogActions,
  DialogClose,
  DialogDescription,
  DialogPopup,
  DialogTitle,
} from "../../ui/dialog.tsx"

/** W3.5. The Paper is kept for 30 days and then purged, with no undo. */
export function DeletePaperDialog({
  open,
  onOpenChange,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="w-[400px]">
        <DialogTitle className="text-15">
          <Trans>Delete this paper?</Trans>
        </DialogTitle>
        <DialogDescription>
          <Trans>This can't be undone.</Trans>
        </DialogDescription>
        <DialogActions>
          <DialogClose render={<Button variant="outline" size="sm" />}>
            <Trans>Cancel</Trans>
          </DialogClose>
          <Button
            variant="dark"
            size="sm"
            onClick={() => {
              onConfirm()
              onOpenChange(false)
            }}
          >
            <Trans>Delete</Trans>
          </Button>
        </DialogActions>
      </DialogPopup>
    </Dialog>
  )
}
