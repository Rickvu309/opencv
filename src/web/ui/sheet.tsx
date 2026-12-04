import { t } from "@lingui/core/macro"
import { Drawer } from "@base-ui/react/drawer"
import { X } from "lucide-react"
import type { ComponentProps, ReactNode } from "react"
import { cx } from "./cx.ts"

/**
 * A bottom sheet for phones, on Base UI's Drawer: it traps focus and returns it, closes on
 * Escape or the backdrop, and drags down to close. Base UI captures the pointer, tracks the
 * finger 1:1 and dismisses past a distance or on a fast flick; theme.css draws the motion.
 */
export function Sheet(props: Omit<ComponentProps<typeof Drawer.Root>, "swipeDirection">) {
  return <Drawer.Root swipeDirection="down" {...props} />
}

export const SheetTrigger = Drawer.Trigger
export const SheetClose = Drawer.Close

export function SheetPopup({
  title,
  children,
  className,
  finalFocus,
}: {
  title: ReactNode
  children: ReactNode
  className?: string
  /** Where focus goes on close, when not back to the trigger, such as a text editor. */
  finalFocus?: ComponentProps<typeof Drawer.Popup>["finalFocus"]
}) {
  return (
    <Drawer.Portal>
      <Drawer.Backdrop className="sheet-backdrop fixed inset-0 z-40 bg-scrim" />
      <Drawer.Viewport className="fixed inset-0 z-50 flex items-end">
        <Drawer.Popup
          {...(finalFocus === undefined ? {} : { finalFocus })}
          className={cx(
            "sheet-popup flex max-h-[calc(100dvh-44px-env(safe-area-inset-top,0px))] w-full flex-col",
            "rounded-t-18 bg-card pb-[env(safe-area-inset-bottom,0px)] text-ink shadow-float outline-none",
            className,
          )}
        >
          {/* The handle and the title row are where a drag starts, so neither selects text. */}
          <div
            aria-hidden
            className="flex h-[22px] shrink-0 touch-none items-center justify-center select-none"
          >
            <span className="h-[5px] w-9 rounded-full bg-line-strong" />
          </div>
          <div className="flex min-h-11 shrink-0 touch-none items-center gap-1 pr-1 pb-1 pl-4 select-none">
            <Drawer.Title className="min-w-0 flex-1 truncate text-15 font-semibold">
              {title}
            </Drawer.Title>
            <Drawer.Close
              aria-label={t`Close`}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink-secondary transition-[background-color,scale] duration-(--duration-micro) ease-micro active:scale-[0.96] active:bg-pressed motion-reduce:active:scale-100"
            >
              <X size={16} strokeWidth={1.5} aria-hidden />
            </Drawer.Close>
          </div>
          <Drawer.Content className="min-h-0 overflow-y-auto overscroll-contain px-2 pb-3">
            {children}
          </Drawer.Content>
        </Drawer.Popup>
      </Drawer.Viewport>
    </Drawer.Portal>
  )
}
