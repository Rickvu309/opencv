import { t } from "@lingui/core/macro"
import type { Editor } from "@tiptap/core"
import { ChevronDown, List, ListChecks, ListOrdered } from "lucide-react"
import { NUMBERINGS, type Numbering, listMarkers } from "../../../../domain/paper/lists.ts"
import { cx } from "../../../ui/cx.ts"
import { Popover, PopoverClose, PopoverPopup, PopoverTrigger } from "../../../ui/popover.tsx"
import { setCheckStrike, setNumbering, toggleList } from "./commands.ts"
import { ToolButton, iconProps, toEditor } from "./tool-button.tsx"
import { runCommand, type ToolbarState } from "./toolbar-state.ts"

const PRESET_ITEMS = [0, 0, 1, 1, 2].map((indent) => ({ indent, checked: null }))

const presetCell =
  "flex flex-col items-start gap-0.5 rounded-8 border border-line bg-card p-2 text-12 text-ink-body " +
  "transition-colors duration-150 ease-micro hover:border-line-strong hover:bg-chip aria-pressed:border-ink"

function Caret({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger
        render={
          <ToolButton
            label={label}
            className="min-w-4 px-0"
            icon={<ChevronDown size={12} aria-hidden />}
          />
        }
      />
      <PopoverPopup finalFocus={toEditor} className="w-auto p-2">
        {children}
      </PopoverPopup>
    </Popover>
  )
}

/** W4.9: whether checked items are struck. */
export function CheckListTool({ editor, list }: { editor: Editor; list: ToolbarState["list"] }) {
  const inCheck = list?.style === "check"
  return (
    <span className="flex items-center">
      <ToolButton
        label={t`Checklist`}
        shortcut="⌘⇧9"
        active={inCheck}
        icon={<ListChecks {...iconProps} />}
        onClick={() => runCommand(editor, toggleList("check"))}
      />
      <Caret label={t`Checklist style`}>
        <div className="flex gap-2">
          {[true, false].map((strike) => (
            <PopoverClose
              key={String(strike)}
              aria-label={strike ? t`Strike checked items` : t`Keep checked items plain`}
              aria-pressed={inCheck && list?.strike === strike}
              className={cx(presetCell, "w-24")}
              onClick={() => runCommand(editor, setCheckStrike(strike))}
            >
              <span className="flex items-center gap-1.5">
                ☐ <span className="h-1.5 w-12 rounded-full bg-line-strong" />
              </span>
              <span className="flex items-center gap-1.5">
                ☑{" "}
                <span
                  className={cx(
                    "relative h-1.5 w-12 rounded-full bg-line-strong",
                    strike &&
                      "after:absolute after:inset-x-0 after:top-0.5 after:h-px after:bg-ink",
                  )}
                />
              </span>
            </PopoverClose>
          ))}
        </div>
      </Caret>
    </span>
  )
}

export function BulletListTool({ editor, list }: { editor: Editor; list: ToolbarState["list"] }) {
  return (
    <ToolButton
      label={t`Bulleted list`}
      shortcut="⌘⇧8"
      active={list?.style === "bullet"}
      icon={<List {...iconProps} />}
      onClick={() => runCommand(editor, toggleList("bullet"))}
    />
  )
}

/** W4.10: the numbering presets, each drawn with the markers it produces. */
export function NumberedListTool({ editor, list }: { editor: Editor; list: ToolbarState["list"] }) {
  const current = list?.style === "numbered" ? (list.numbering ?? "1.") : null
  return (
    <span className="flex items-center">
      <ToolButton
        label={t`Numbered list`}
        shortcut="⌘⇧7"
        active={current !== null}
        icon={<ListOrdered {...iconProps} />}
        onClick={() => runCommand(editor, toggleList("numbered"))}
      />
      <Caret label={t`Numbered list style`}>
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(NUMBERINGS) as Numbering[]).map((numbering) => (
            <PopoverClose
              key={numbering}
              aria-label={t`Numbered ${numbering}`}
              aria-pressed={current === numbering}
              className={cx(presetCell, "w-20 font-mono")}
              onClick={() => runCommand(editor, setNumbering(numbering))}
            >
              {listMarkers({ style: "numbered", numbering, items: PRESET_ITEMS }).map(
                (marker, i) => (
                  <span key={i} style={{ paddingLeft: `${PRESET_ITEMS[i]!.indent * 6}px` }}>
                    {marker}
                  </span>
                ),
              )}
            </PopoverClose>
          ))}
        </div>
      </Caret>
    </span>
  )
}
