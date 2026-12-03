import { useRouter } from "@tanstack/react-router"
import type { AnchorHTMLAttributes } from "react"
import { cx } from "../ui/cx.ts"

/** W2-W6 nav row: 28 high, 16 px icon, 13/m label, `selected` fill when current. */
export const navItemClass = cx(
  "flex h-7 min-w-0 items-center gap-2 rounded-6 px-2 text-13 font-medium text-ink-secondary",
  "transition-colors duration-150 ease-micro hover:bg-selected/60 hover:text-ink",
  "aria-[current=page]:bg-selected aria-[current=page]:text-ink [&>svg]:shrink-0",
)

/** A link to a path the route tree does not type yet, still navigated in the app. */
export function HrefLink({
  href,
  onClick,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const router = useRouter()
  return (
    <a
      href={href}
      onClick={(event) => {
        onClick?.(event)
        if (event.defaultPrevented || event.button !== 0) return
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        void router.navigate({ href })
      }}
      {...props}
    />
  )
}
