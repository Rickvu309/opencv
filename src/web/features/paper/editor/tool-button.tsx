import type { ButtonHTMLAttributes, ReactNode } from "react"
import { cx } from "../../../ui/cx.ts"
import { Tooltip } from "../../../ui/tooltip.tsx"

export type ToolButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  readonly label: string
  readonly shortcut?: string
  readonly icon: ReactNode
  readonly active?: boolean
}

/** A toolbar button. Pressing keeps the selection, so a command lands where the caret was. */
export function ToolButton({
  label,
  shortcut,
  icon,
  active,
  className,
  ...props
}: ToolButtonProps) {
  return (
    <Tooltip label={label} {...(shortcut ? { shortcut } : {})}>
      <button
        type="button"
        aria-label={label}
        {...(active === undefined ? {} : { "aria-pressed": active })}
        onMouseDown={(e) => e.preventDefault()}
        className={cx(
          "inline-flex h-8 min-w-8 shrink-0 items-center justify-center gap-0.5 rounded-6 px-1 text-ink-secondary",
          "transition-colors duration-150 ease-micro hover:bg-chip hover:text-ink",
          "aria-pressed:bg-selected aria-pressed:text-ink data-popup-open:bg-selected",
          "disabled:pointer-events-none disabled:text-ink-muted/60",
          className,
        )}
        {...props}
      >
        {icon}
      </button>
    </Tooltip>
  )
}

export function ToolDivider() {
  return <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-line" />
}

export const iconProps = { size: 16, strokeWidth: 1.75, "aria-hidden": true } as const

/** Menus and popovers hand focus back to the sheet, so typing continues where it was. */
export const toEditor = () => document.querySelector<HTMLElement>(".paper-editable")
