import { Check, Info } from "lucide-react"
import { t } from "@lingui/core/macro"
import { Toaster as Sonner } from "sonner"

export { toast } from "sonner"

export function Toaster() {
  return (
    <Sonner
      position="bottom-center"
      containerAriaLabel={t`Notifications`}
      offset={24}
      icons={{
        success: <Check aria-hidden className="size-4" strokeWidth={2} />,
        info: <Info aria-hidden className="size-4" strokeWidth={2} />,
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "flex min-h-11 w-auto max-w-[min(560px,calc(100vw-32px))] items-center gap-3 rounded-22 bg-ink py-1.5 pr-1.5 pl-4 text-14 font-medium text-ink-on-dark shadow-float",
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
