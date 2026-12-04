import { Check, Info } from "lucide-react"
import { t } from "@lingui/core/macro"
import { Toaster as Sonner } from "sonner"
import { useCompact } from "../lib/compact.ts"

export { toast } from "sonner"

/** Phones lift toasts above the tab bar (48 px tabs and 8 px of padding) and the home indicator. */
const ABOVE_TAB_BAR = { bottom: "calc(68px + env(safe-area-inset-bottom, 0px))" }

export function Toaster() {
  const compact = useCompact()
  return (
    <Sonner
      position="bottom-center"
      containerAriaLabel={t`Notifications`}
      // Sonner switches to `mobileOffset` under 600 px; 600 to 639 px is still a phone here.
      offset={compact ? ABOVE_TAB_BAR : 24}
      mobileOffset={ABOVE_TAB_BAR}
      // W1.2 and W4.17 draw one 44 px line up to 560 px wide; Sonner's 356 px default wraps them.
      style={{ "--width": "560px" } as React.CSSProperties}
      // Under 600 px Sonner pins both sides and also sets width 100%, which pushes the centre 16 px right.
      className="max-[600px]:!w-auto"
      icons={{
        success: <Check aria-hidden className="size-4" strokeWidth={2} />,
        info: <Info aria-hidden className="size-4" strokeWidth={2} />,
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "inset-x-0 mx-auto flex min-h-11 w-fit max-w-[min(560px,calc(100vw-32px))] items-center gap-3 rounded-22 bg-ink py-1.5 pr-1.5 pl-4 text-14 font-medium text-ink-on-dark shadow-float",
          content: "min-w-0",
          // A long or translated title wraps inside the phone's width instead of running off it.
          title: "min-w-0 py-1 text-pretty",
          icon: "flex size-4 shrink-0 text-ink-on-dark",
          actionButton:
            "ml-auto h-8 shrink-0 whitespace-nowrap rounded-full bg-ink-on-dark/12 px-3 text-13 font-medium text-ink-on-dark transition-colors duration-150 ease-micro hover:bg-ink-on-dark/20",
        },
      }}
    />
  )
}
