import { Menu as BaseMenu } from "@base-ui/react/menu"
import { ChevronRight } from "lucide-react"
import type { ComponentProps, ReactNode } from "react"
import { cx, type WithClassName } from "./cx.ts"

export const Menu = BaseMenu.Root
export const MenuTrigger = BaseMenu.Trigger
export const MenuSubmenu = BaseMenu.SubmenuRoot

const popup =
  "min-w-48 origin-(--transform-origin) rounded-10 border border-line bg-card p-1 text-ink shadow-menu outline-none " +
  "transition-[opacity,scale] duration-150 ease-micro data-starting-style:scale-[0.97] data-starting-style:opacity-0 " +
  "data-ending-style:scale-[0.97] data-ending-style:opacity-0 motion-reduce:transition-none"

const row =
  "flex h-8 cursor-default items-center gap-2 rounded-6 px-2 text-14 outline-none select-none " +
  "data-highlighted:bg-chip data-disabled:text-ink-muted"

export type MenuPopupProps = WithClassName<ComponentProps<typeof BaseMenu.Popup>> & {
  side?: ComponentProps<typeof BaseMenu.Positioner>["side"]
  align?: ComponentProps<typeof BaseMenu.Positioner>["align"]
}

export function MenuPopup({ side, align = "start", className, ...props }: MenuPopupProps) {
  return (
    <BaseMenu.Portal>
      <BaseMenu.Positioner side={side} align={align} sideOffset={6} className="z-50 outline-none">
        <BaseMenu.Popup className={cx(popup, className)} {...props} />
      </BaseMenu.Positioner>
    </BaseMenu.Portal>
  )
}

export type MenuItemProps = WithClassName<ComponentProps<typeof BaseMenu.Item>> & {
  icon?: ReactNode
  shortcut?: string
}

export function MenuItem({ icon, shortcut, children, className, ...props }: MenuItemProps) {
  return (
    <BaseMenu.Item className={cx(row, className)} {...props}>
      {icon && <span className="flex size-4 text-ink-secondary">{icon}</span>}
      <span className="flex-1">{children}</span>
      {shortcut && <kbd className="font-sans text-12 text-ink-muted">{shortcut}</kbd>}
    </BaseMenu.Item>
  )
}

export function MenuSubmenuTrigger({
  icon,
  children,
  className,
  ...props
}: WithClassName<ComponentProps<typeof BaseMenu.SubmenuTrigger>> & { icon?: ReactNode }) {
  return (
    <BaseMenu.SubmenuTrigger className={cx(row, "data-popup-open:bg-chip", className)} {...props}>
      {icon && <span className="flex size-4 text-ink-secondary">{icon}</span>}
      <span className="flex-1">{children}</span>
      <ChevronRight aria-hidden className="size-4 text-ink-muted" />
    </BaseMenu.SubmenuTrigger>
  )
}

export function MenuSeparator() {
  return <BaseMenu.Separator className="mx-2 my-1 h-px bg-line" />
}
