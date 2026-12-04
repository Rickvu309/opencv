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
        <DialogTitle className="text-15">Delete this paper?</DialogTitle>
        <DialogDescription>This can't be undone.</DialogDescription>
        <DialogActions>
          <DialogClose render={<Button variant="outline" size="sm" />}>Cancel</DialogClose>
          <Button
            variant="dark"
            size="sm"
            onClick={() => {
              onConfirm()
              onOpenChange(false)
            }}
          >
            Delete
          </Button>
        </DialogActions>
      </DialogPopup>
    </Dialog>
  )
}
