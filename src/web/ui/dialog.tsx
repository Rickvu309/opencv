import { t } from "@lingui/core/macro"
import { Dialog as BaseDialog } from "@base-ui/react/dialog"
import type { ComponentProps, ReactElement, ReactNode } from "react"
import { Button } from "./button.tsx"
import { cx, type WithClassName } from "./cx.ts"

export const Dialog = BaseDialog.Root
export const DialogTrigger = BaseDialog.Trigger
export const DialogClose = BaseDialog.Close

export function DialogPopup({
  className,
  ...props
}: WithClassName<ComponentProps<typeof BaseDialog.Popup>>) {
  return (
    <BaseDialog.Portal>
      <BaseDialog.Backdrop
        className={cx(
          "fixed inset-0 z-40 bg-scrim transition-opacity duration-150 ease-micro",
          "data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none",
        )}
      />
      <BaseDialog.Popup
        className={cx(
          "fixed top-1/2 left-1/2 z-50 w-[420px] max-w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2",
          "rounded-14 bg-card p-6 text-ink shadow-dialog outline-none",
          "transition-[opacity,scale] duration-150 ease-micro data-starting-style:scale-[0.97] data-starting-style:opacity-0",
          "data-ending-style:scale-[0.97] data-ending-style:opacity-0 motion-reduce:transition-none",
          className,
        )}
        {...props}
      />
    </BaseDialog.Portal>
  )
}

export function DialogTitle({
  className,
  ...props
}: WithClassName<ComponentProps<typeof BaseDialog.Title>>) {
  return <BaseDialog.Title className={cx("text-18 font-semibold", className)} {...props} />
}

export function DialogDescription({
  className,
  ...props
}: WithClassName<ComponentProps<typeof BaseDialog.Description>>) {
  return (
    <BaseDialog.Description
      className={cx("mt-2 text-14 text-ink-secondary", className)}
      {...props}
    />
  )
}

export function DialogActions({ children }: { children: ReactNode }) {
  return <div className="mt-6 flex justify-end gap-2">{children}</div>
}

export type ConfirmDialogProps = {
  trigger: ReactElement
  title: string
  description: ReactNode
  confirmLabel: string
  cancelLabel?: string
  onConfirm: () => void
}

export function ConfirmDialog({
  trigger,
  title,
  description,
  confirmLabel,
  cancelLabel = t`Cancel`,
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <Dialog>
      <DialogTrigger render={trigger} />
      <DialogPopup>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        <DialogActions>
          <DialogClose render={<Button variant="outline" />}>{cancelLabel}</DialogClose>
          <DialogClose render={<Button variant="dark" onClick={onConfirm} />}>
            {confirmLabel}
          </DialogClose>
        </DialogActions>
      </DialogPopup>
    </Dialog>
  )
}
