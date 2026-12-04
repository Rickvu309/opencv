import type { ComponentProps } from "react"
import { cx } from "./cx.ts"

export type InputSize = "lg" | "md" | "sm" | "xs"

const sizes: Record<InputSize, string> = {
  lg: "h-11 px-3.5 text-16 sm:text-15",
  md: "h-9 px-3 text-16 sm:text-14",
  sm: "h-8 px-2.5 text-13",
  /** In place of a 13 px line of text, such as a card title being renamed. */
  xs: "h-6 px-1.5 text-13",
}

export type InputProps = Omit<ComponentProps<"input">, "size"> & {
  size?: InputSize
}

export function Input({ size = "md", className, ...props }: InputProps) {
  return (
    <input
      className={cx(
        "rounded-10 border border-line bg-card text-ink placeholder:text-ink-muted",
        "transition-[border-color,box-shadow] duration-150 ease-micro",
        "focus-visible:border-focus focus-visible:shadow-[0_0_0_3px_rgb(109_120_213/0.35)] focus-visible:outline-none",
        "aria-invalid:border-error disabled:bg-field disabled:text-ink-muted",
        sizes[size],
        className,
      )}
      {...props}
    />
  )
}
