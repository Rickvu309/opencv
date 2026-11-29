import { Popover as BasePopover } from "@base-ui/react/popover"
import type { ComponentProps } from "react"
import { cx, type WithClassName } from "./cx.ts"

export const Popover = BasePopover.Root
export const PopoverTrigger = BasePopover.Trigger
export const PopoverClose = BasePopover.Close

export type PopoverPopupProps = WithClassName<ComponentProps<typeof BasePopover.Popup>> & {
  side?: ComponentProps<typeof BasePopover.Positioner>["side"]
  align?: ComponentProps<typeof BasePopover.Positioner>["align"]
}

export function PopoverPopup({ side, align = "start", className, ...props }: PopoverPopupProps) {
  return (
    <BasePopover.Portal>
      <BasePopover.Positioner
        side={side}
        align={align}
        sideOffset={6}
        className="z-50 outline-none"
      >
        <BasePopover.Popup
          className={cx(
            "origin-(--transform-origin) rounded-10 border border-line bg-card p-3 text-14 text-ink shadow-menu outline-none",
            "transition-[opacity,scale] duration-150 ease-micro data-starting-style:scale-[0.97] data-starting-style:opacity-0",
            "data-ending-style:scale-[0.97] data-ending-style:opacity-0 motion-reduce:transition-none",
            className,
          )}
          {...props}
        />
      </BasePopover.Positioner>
    </BasePopover.Portal>
  )
}

export function PopoverTitle({
  className,
  ...props
}: WithClassName<ComponentProps<typeof BasePopover.Title>>) {
  return <BasePopover.Title className={cx("text-13 font-semibold", className)} {...props} />
}
