import { t } from "@lingui/core/macro"
import { Select as BaseSelect } from "@base-ui/react/select"
import { Check, ChevronDown } from "lucide-react"
import { cx } from "./cx.ts"

export type SelectOption = { value: string; label: string }

export type SelectProps = {
  options: readonly SelectOption[]
  value?: string | null
  defaultValue?: string | null
  onValueChange?: (value: string | null) => void
  placeholder?: string
  "aria-label"?: string
  disabled?: boolean
  className?: string
}

export function Select({
  options,
  value,
  defaultValue,
  onValueChange,
  placeholder = t`Select`,
  disabled,
  className,
  ...props
}: SelectProps) {
  return (
    <BaseSelect.Root
      items={options}
      value={value}
      defaultValue={defaultValue}
      onValueChange={(next) => onValueChange?.(next)}
      disabled={disabled}
    >
      <BaseSelect.Trigger
        aria-label={props["aria-label"]}
        className={cx(
          "inline-flex h-8 min-w-36 items-center justify-between gap-2 rounded-8 border border-line bg-card px-2.5 text-13 text-ink",
          "transition-colors duration-150 ease-micro hover:bg-panel data-popup-open:bg-panel",
          "data-disabled:bg-field data-disabled:text-ink-muted",
          className,
        )}
      >
        <BaseSelect.Value placeholder={placeholder} />
        <BaseSelect.Icon className="flex text-ink-muted">
          <ChevronDown aria-hidden className="size-4" />
        </BaseSelect.Icon>
      </BaseSelect.Trigger>
      <BaseSelect.Portal>
        <BaseSelect.Positioner
          sideOffset={6}
          alignItemWithTrigger={false}
          className="z-50 outline-none"
        >
          <BaseSelect.Popup
            className={cx(
              "min-w-(--anchor-width) origin-(--transform-origin) rounded-10 border border-line bg-card p-1 shadow-menu outline-none",
              "transition-[opacity,scale] duration-150 ease-micro data-starting-style:scale-[0.97] data-starting-style:opacity-0",
              "data-ending-style:scale-[0.97] data-ending-style:opacity-0 motion-reduce:transition-none",
            )}
          >
            <BaseSelect.List>
              {options.map((option) => (
                <BaseSelect.Item
                  key={option.value}
                  value={option.value}
                  className="flex h-8 cursor-default items-center gap-2 rounded-6 pr-2 pl-2 text-13 text-ink outline-none select-none data-highlighted:bg-chip"
                >
                  <BaseSelect.ItemText className="flex-1">{option.label}</BaseSelect.ItemText>
                  <BaseSelect.ItemIndicator className="flex">
                    <Check aria-hidden className="size-4 text-ink-secondary" />
                  </BaseSelect.ItemIndicator>
                </BaseSelect.Item>
              ))}
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  )
}
