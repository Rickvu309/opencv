import { Check } from "lucide-react"
import { Toaster as Sonner } from "sonner"

export { toast } from "sonner"

export function Toaster() {
  return (
    <Sonner
      position="bottom-center"
      offset={24}
      icons={{ success: <Check aria-hidden className="size-4" strokeWidth={2} /> }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "flex h-11 w-auto items-center gap-3 rounded-22 bg-ink py-1.5 pr-1.5 pl-4 text-14 font-medium text-ink-on-dark shadow-float",
          title: "whitespace-nowrap",
          icon: "flex size-4 text-ink-on-dark",
          actionButton:
            "ml-auto h-8 rounded-full bg-ink-on-dark/12 px-3 text-13 font-medium text-ink-on-dark transition-colors duration-150 ease-micro hover:bg-ink-on-dark/20",
        },
      }}
    />
  )
}
