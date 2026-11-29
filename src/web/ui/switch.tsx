import { Switch as BaseSwitch } from "@base-ui/react/switch"
import type { ComponentProps } from "react"
import { cx, type WithClassName } from "./cx.ts"

export function Switch({
  className,
  ...props
}: WithClassName<ComponentProps<typeof BaseSwitch.Root>>) {
  return (
    <BaseSwitch.Root
      className={cx(
        "relative inline-flex h-5 w-8 shrink-0 rounded-full bg-line-strong p-0.5 transition-colors duration-150 ease-micro",
        "data-checked:bg-action data-disabled:opacity-50 motion-reduce:transition-none",
        className,
      )}
      {...props}
    >
      <BaseSwitch.Thumb className="size-4 rounded-full bg-card shadow-card transition-transform duration-150 ease-micro data-checked:translate-x-3 motion-reduce:transition-none" />
    </BaseSwitch.Root>
  )
}
