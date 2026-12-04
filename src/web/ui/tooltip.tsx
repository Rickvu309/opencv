import { Tooltip as BaseTooltip } from "@base-ui/react/tooltip"
import type { ReactElement } from "react"

export const TooltipProvider = BaseTooltip.Provider

export type TooltipProps = {
  label: string
  shortcut?: string
  children: ReactElement
  side?: "top" | "bottom" | "left" | "right"
}

export function Tooltip({ label, shortcut, children, side = "bottom" }: TooltipProps) {
  return (
    <BaseTooltip.Root>
      <BaseTooltip.Trigger render={children} />
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner side={side} sideOffset={6} className="z-50">
          <BaseTooltip.Popup className="flex items-center gap-1.5 rounded-6 bg-action px-2 py-1 text-12 font-medium text-ink-on-dark transition-opacity duration-150 ease-micro data-starting-style:opacity-0 data-ending-style:opacity-0 data-instant:transition-none motion-reduce:transition-none">
            {label}
            {shortcut && <kbd className="font-sans text-ink-on-dark/70">{shortcut}</kbd>}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  )
}
