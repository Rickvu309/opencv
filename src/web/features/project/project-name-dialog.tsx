import { t } from "@lingui/core/macro"
import { useState } from "react"
import { Button } from "../../ui/button.tsx"
import { Dialog, DialogActions, DialogPopup, DialogTitle } from "../../ui/dialog.tsx"
import { Input } from "../../ui/input.tsx"

/** Names a new Project or renames one. Enter saves; an empty name can't be saved. */
export function ProjectNameDialog({
  open,
  title,
  initial = "",
  action,
  busy = false,
  onSave,
  onClose,
}: {
  open: boolean
  title: string
  initial?: string
  action: string
  busy?: boolean
  onSave: (name: string) => void
  onClose: () => void
}) {
  const [name, setName] = useState(initial)
  const [seen, setSeen] = useState(open)
  if (open !== seen) {
    setSeen(open)
    if (open) setName(initial)
  }
  const ready = name.trim().length > 0 && !busy
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogPopup>
        <DialogTitle>{title}</DialogTitle>
        <form
          className="mt-4 flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault()
            if (ready) onSave(name.trim())
          }}
        >
          <Input
            autoFocus
            aria-label={t`Project name`}
            placeholder={t`Product roles`}
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
          <DialogActions>
            <Button type="button" variant="text" onClick={onClose}>
              {t`Cancel`}
            </Button>
            <Button type="submit" variant="dark" disabled={!ready}>
              {action}
            </Button>
          </DialogActions>
        </form>
      </DialogPopup>
    </Dialog>
  )
}
