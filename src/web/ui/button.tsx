import type { ButtonHTMLAttributes, ReactNode } from "react"
import { cx } from "./cx.ts"

export type ButtonVariant = "accent" | "danger" | "dark" | "outline" | "text"
export type ButtonSize = "lg" | "md" | "sm"

const base =
  "inline-flex shrink-0 items-center justify-center gap-1.5 font-medium whitespace-nowrap select-none " +
  "transition-[background-color,transform,box-shadow] duration-150 ease-micro active:scale-[0.97] " +
  "motion-reduce:transition-none motion-reduce:active:scale-100 " +
  "disabled:pointer-events-none disabled:text-ink-muted"

const filledDisabled =
  "disabled:border-transparent disabled:bg-none disabled:bg-selected disabled:shadow-none"

const variants: Record<ButtonVariant, string> = {
  accent:
    "rounded-full bg-linear-to-r from-accent-from via-accent-via to-accent-to text-action shadow-accent hover:brightness-[0.98]",
  danger: "rounded-full border border-error/40 bg-card text-error hover:bg-error/8",
  dark: "rounded-full bg-action text-ink-on-dark hover:bg-action-hover",
  outline: "rounded-full border border-line-strong bg-card text-ink hover:bg-chip",
  text: "rounded-6 text-ink-secondary hover:bg-chip hover:text-ink",
}

const sizes: Record<ButtonSize, string> = {
  lg: "h-11 px-5 text-15",
  md: "h-9 px-4 text-14",
  sm: "h-8 px-3 text-13",
}

const textSizes: Record<ButtonSize, string> = {
  lg: "h-9 px-3 text-15",
  md: "h-8 px-2 text-14",
  sm: "h-7 px-2 text-13",
}

/** The button look, for a link that should read as a button. */
export function buttonClass(variant: ButtonVariant = "outline", size: ButtonSize = "md") {
  return cx(
    base,
    variants[variant],
    variant === "text" ? textSizes[size] : [sizes[size], filledDisabled].join(" "),
  )
}

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
  size?: ButtonSize
}

export function Button({
  variant = "outline",
  size = "md",
  type = "button",
  className,
  ...props
}: ButtonProps) {
  return <button type={type} className={cx(buttonClass(variant, size), className)} {...props} />
}

export type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  label: string
  icon: ReactNode
}

export function IconButton({ label, icon, type = "button", className, ...props }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      className={cx(
        "inline-flex size-7 shrink-0 items-center justify-center rounded-6 text-ink-secondary",
        "transition-colors duration-150 ease-micro hover:bg-chip hover:text-ink data-popup-open:bg-selected",
        "disabled:pointer-events-none disabled:text-ink-muted",
        className,
      )}
      {...props}
    >
      {icon}
    </button>
  )
}
