import { ChevronDown, X } from "lucide-react"
import type { ReactNode } from "react"
import { cx } from "./cx.ts"

export type ChipProps = {
  children: ReactNode
  icon?: ReactNode
  active?: boolean
  caret?: boolean
  onClick?: () => void
  className?: string
}

export function Chip({
  children,
  icon,
  active = false,
  caret = false,
  onClick,
  className,
}: ChipProps) {
  const shape =
    "inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-13 font-medium whitespace-nowrap"
  if (!onClick) {
    return (
      <span className={cx(shape, "bg-chip text-ink-secondary", className)}>
        {icon}
        {children}
      </span>
    )
  }
  return (
    <button
      type="button"
      aria-pressed={caret ? undefined : active}
      onClick={onClick}
      className={cx(
        shape,
        "transition-colors duration-150 ease-micro",
        active
          ? "bg-action text-ink-on-dark hover:bg-action-hover"
          : "border border-line bg-card text-ink-secondary hover:bg-chip hover:text-ink",
        className,
      )}
    >
      {icon}
      {children}
      {caret && <ChevronDown aria-hidden className="size-3.5" />}
      {active && !caret && <X aria-hidden className="size-3.5" />}
    </button>
  )
}
