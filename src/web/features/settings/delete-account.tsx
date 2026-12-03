import { useRouter } from "@tanstack/react-router"
import { useState } from "react"
import { DELETE_WORD, confirmsDelete } from "../../../domain/commands/account-delete.ts"
import { SETTINGS } from "../../i18n/settings.ts"
import { forgetLogin, markAccountDeleted, postJson } from "../../lib/session.ts"
import { Button } from "../../ui/button.tsx"
import {
  Dialog,
  DialogActions,
  DialogClose,
  DialogDescription,
  DialogPopup,
  DialogTitle,
} from "../../ui/dialog.tsx"
import { Input } from "../../ui/input.tsx"
import { clearPending } from "../paper/editor/pending-store.ts"
import { toast } from "../../ui/toast.tsx"

const COPY = SETTINGS.deleteDialog

/** What this device keeps for the person: unsent Paper steps and `opencv.*` settings. */
async function forgetThisDevice() {
  await clearPending().catch(() => undefined)
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("opencv.")) localStorage.removeItem(key)
    }
  } catch {}
}

/** W6.5. Delete account opens only once the person has typed DELETE. */
export function DeleteAccountDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [typed, setTyped] = useState("")
  const [busy, setBusy] = useState(false)

  async function remove() {
    setBusy(true)
    const res = await postJson("/api/account/delete", { confirm: DELETE_WORD }).catch(() => null)
    if (!res?.ok) {
      setBusy(false)
      toast(COPY.failed)
      return
    }
    // Leave the shell first: clearing its queries while it is mounted refetches them as nobody.
    await router.navigate({ to: "/login" })
    markAccountDeleted()
    forgetLogin()
    await forgetThisDevice()
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return
        if (!next) setTyped("")
        onOpenChange(next)
      }}
    >
      <DialogPopup className="w-[400px]">
        <DialogTitle>{COPY.title}</DialogTitle>
        <DialogDescription>{COPY.body}</DialogDescription>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (confirmsDelete(typed)) void remove()
          }}
        >
          <label htmlFor="delete-confirm" className="mt-5 block text-13 font-medium text-ink">
            {COPY.typeToConfirm}
          </label>
          <Input
            id="delete-confirm"
            className="mt-2 w-full"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
          <DialogActions>
            <DialogClose render={<Button variant="outline" disabled={busy} />}>
              {COPY.cancel}
            </DialogClose>
            <Button type="submit" variant="dark" disabled={!confirmsDelete(typed) || busy}>
              {busy ? COPY.deleting : COPY.confirm}
            </Button>
          </DialogActions>
        </form>
      </DialogPopup>
    </Dialog>
  )
}
