import { t } from "@lingui/core/macro"
import type { Editor } from "@tiptap/core"
import {
  ChevronDown,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignJustify,
  TextAlignStart,
} from "lucide-react"
import type { Align as AlignValue } from "../../../../domain/paper/schema.ts"
import { Popover, PopoverPopup, PopoverTrigger } from "../../../ui/popover.tsx"
import { setAlign } from "./commands.ts"
import { ToolButton, iconProps, toEditor } from "./tool-button.tsx"
import { runCommand } from "./toolbar-state.ts"

const ALIGNS: {
  value: AlignValue
  label: string
  shortcut: string
  Icon: typeof TextAlignStart
}[] = [
  { value: "left", label: t`Left align`, shortcut: "⌘⇧L", Icon: TextAlignStart },
  { value: "center", label: t`Center align`, shortcut: "⌘⇧E", Icon: TextAlignCenter },
  { value: "right", label: t`Right align`, shortcut: "⌘⇧R", Icon: TextAlignEnd },
  { value: "justify", label: t`Justify`, shortcut: "⌘⇧J", Icon: TextAlignJustify },
]

/** W4.8: one button opens four, the current one pressed. */
export function AlignTool({ editor, current }: { editor: Editor; current: AlignValue }) {
  const { Icon } = ALIGNS.find((a) => a.value === current)!
  const icon = <Icon {...iconProps} />
  return (
    <Popover>
      <PopoverTrigger
        render={
          <ToolButton
            label={t`Align`}
            icon={
              <>
                {icon}
                <ChevronDown size={12} aria-hidden />
              </>
            }
          />
        }
      />
      <PopoverPopup finalFocus={toEditor} className="flex w-auto gap-1 p-2">
        {ALIGNS.map(({ value, label, shortcut, Icon }) => (
          <ToolButton
            key={value}
            label={label}
            shortcut={shortcut}
            active={value === current}
            className="size-9"
            icon={<Icon {...iconProps} />}
            onClick={() => runCommand(editor, setAlign(value))}
          />
        ))}
      </PopoverPopup>
    </Popover>
  )
}
