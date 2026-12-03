import { t } from "@lingui/core/macro"
import { useRef } from "react"
import { toNfc } from "../../../domain/text.ts"
import { Input } from "../../ui/input.tsx"

/** W3.6: the card's title turns into an input with its text selected. Enter or leaving keeps it. */
export function RenameInput({
  title,
  onDone,
}: {
  title: string
  onDone: (next: string | null) => void
}) {
  const done = useRef(false)
  const finish = (value: string | null) => {
    if (done.current) return
    done.current = true
    const next = value === null ? "" : toNfc(value.trim())
    onDone(next !== "" && next !== title ? next : null)
  }
  return (
    <Input
      size="xs"
      aria-label={t`Paper title`}
      defaultValue={title}
      maxLength={200}
      autoFocus
      autoComplete="off"
      spellCheck={false}
      onFocus={(event) => event.currentTarget.select()}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return
        if (event.key === "Enter") finish(event.currentTarget.value)
        if (event.key === "Escape") finish(null)
      }}
      onBlur={(event) => finish(event.currentTarget.value)}
      className="-mx-1.5 -my-[3.5px] w-[calc(100%+12px)] font-medium"
    />
  )
}
