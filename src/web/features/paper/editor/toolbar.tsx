import { t } from "@lingui/core/macro"
import type { Editor } from "@tiptap/core"
import {
  Baseline,
  Bold,
  Highlighter,
  Italic,
  Minus,
  Plus,
  Printer,
  Redo2,
  SpellCheck,
  Strikethrough,
  Underline,
  Undo2,
} from "lucide-react"
import { redo, undo } from "@tiptap/pm/history"
import { COLOR_TOKENS, HIGHLIGHT_TOKENS } from "../../../../domain/paper/schema.ts"
import { SIZES } from "../../../../domain/paper/templates.ts"
import { cx } from "../../../ui/cx.ts"
import { Popover, PopoverClose, PopoverPopup, PopoverTrigger } from "../../../ui/popover.tsx"
import { setMark, stepSize, toggleMark } from "./commands.ts"
import { FontMenu } from "./font-menu.tsx"
import { BulletListTool, NumberedListTool } from "./list-styles.tsx"
import { MoreTools, MoreToolsButton } from "./more-tools.tsx"
import { StyleMenu } from "./style-menu.tsx"
import { ToolButton, ToolDivider, iconProps, toEditor } from "./tool-button.tsx"
import { runCommand, useToolbarState } from "./toolbar-state.ts"
import { ZoomMenu } from "./zoom.tsx"

function Swatches({
  editor,
  mark,
  tokens,
  current,
  label,
}: {
  editor: Editor
  mark: "color" | "highlight"
  tokens: readonly string[]
  current: string | null
  label: string
}) {
  const cell =
    "size-6 rounded-full border border-line transition-transform duration-150 ease-micro hover:scale-110 aria-pressed:ring-2 aria-pressed:ring-focus"
  return (
    <div className="flex items-center gap-1.5">
      <PopoverClose
        aria-label={t`No ${label.toLowerCase()}`}
        aria-pressed={current === null}
        className={cx(cell, "paper-swatch-none")}
        onClick={() => runCommand(editor, setMark(mark, null))}
      />
      {tokens.map((token) => (
        <PopoverClose
          key={token}
          aria-label={`${label} ${token}`}
          aria-pressed={current === token}
          data-swatch={mark}
          data-token={token}
          className={cell}
          onClick={() => runCommand(editor, setMark(mark, { token }))}
        />
      ))}
    </div>
  )
}

function ColorTool({
  editor,
  mark,
  current,
  empty,
}: {
  editor: Editor
  mark: "color" | "highlight"
  current: string | null
  empty: boolean
}) {
  const label = mark === "color" ? t`Text color` : t`Highlight color`
  const Icon = mark === "color" ? Baseline : Highlighter
  return (
    <Popover>
      <PopoverTrigger
        disabled={empty}
        render={<ToolButton label={label} icon={<Icon {...iconProps} />} />}
      />
      <PopoverPopup finalFocus={toEditor} className="w-auto p-2.5">
        <Swatches
          editor={editor}
          mark={mark}
          tokens={mark === "color" ? COLOR_TOKENS : HIGHLIGHT_TOKENS}
          current={current}
          label={label}
        />
      </PopoverPopup>
    </Popover>
  )
}

/** W4.3's toolbar. The second row sits inline when the toolbar is wide enough (W4.5). */
export function Toolbar({
  editor,
  zoom,
  onZoom,
  spellcheck,
  onSpellcheck,
  onPrint,
}: {
  editor: Editor
  zoom: number
  onZoom: (zoom: number) => void
  spellcheck: boolean
  onSpellcheck: (on: boolean) => void
  onPrint: () => void
}) {
  const state = useToolbarState(editor)
  const size = state.design.size
  return (
    <div
      role="toolbar"
      aria-label={t`Formatting`}
      className="@container mx-4 flex h-11 min-w-0 shrink-0 items-center gap-0.5 overflow-hidden rounded-full bg-card px-3 shadow-toolbar"
    >
      <ToolButton
        label={t`Undo`}
        shortcut="⌘Z"
        disabled={!state.canUndo}
        icon={<Undo2 {...iconProps} />}
        onClick={() => runCommand(editor, undo)}
      />
      <ToolButton
        label={t`Redo`}
        shortcut="⌘⇧Z"
        disabled={!state.canRedo}
        icon={<Redo2 {...iconProps} />}
        onClick={() => runCommand(editor, redo)}
      />
      <ToolButton
        label={t`Print`}
        shortcut="⌘P"
        icon={<Printer {...iconProps} />}
        onClick={onPrint}
      />
      <ToolButton
        label={t`Spelling`}
        active={spellcheck}
        icon={<SpellCheck {...iconProps} />}
        onClick={() => onSpellcheck(!spellcheck)}
      />
      <ZoomMenu zoom={zoom} onZoom={onZoom} />
      <ToolDivider />
      <StyleMenu editor={editor} current={state.style} />
      <ToolDivider />
      <FontMenu editor={editor} current={state.design.font} />
      <ToolDivider />
      <ToolButton
        label={t`Decrease font size`}
        disabled={size === SIZES[0]}
        icon={<Minus {...iconProps} />}
        onClick={() => runCommand(editor, stepSize(-1))}
      />
      <output
        aria-label={t`Font size`}
        className="flex h-7 w-9 items-center justify-center rounded-6 border border-line-strong text-14 text-ink"
      >
        {size}
      </output>
      <ToolButton
        label={t`Increase font size`}
        disabled={size === SIZES.at(-1)}
        icon={<Plus {...iconProps} />}
        onClick={() => runCommand(editor, stepSize(1))}
      />
      <ToolDivider />
      <ToolButton
        label={t`Bold`}
        shortcut="⌘B"
        active={state.marks.bold}
        icon={<Bold {...iconProps} />}
        onClick={() => runCommand(editor, toggleMark("bold"))}
      />
      <ToolButton
        label={t`Italic`}
        shortcut="⌘I"
        active={state.marks.italic}
        icon={<Italic {...iconProps} />}
        onClick={() => runCommand(editor, toggleMark("italic"))}
      />
      <ToolButton
        label={t`Underline`}
        shortcut="⌘U"
        active={state.marks.underline}
        icon={<Underline {...iconProps} />}
        onClick={() => runCommand(editor, toggleMark("underline"))}
      />
      <ToolButton
        label={t`Strikethrough`}
        shortcut="⌘⇧X"
        active={state.marks.strike}
        icon={<Strikethrough {...iconProps} />}
        onClick={() => runCommand(editor, toggleMark("strike"))}
      />
      <ColorTool editor={editor} mark="color" current={state.color} empty={state.empty} />
      <ColorTool editor={editor} mark="highlight" current={state.highlight} empty={state.empty} />
      <span className="hidden items-center gap-0.5 @[1160px]:flex">
        <ToolDivider />
        <MoreTools editor={editor} state={state} />
      </span>
      <span className="flex items-center @[1160px]:hidden">
        <ToolDivider />
        <MoreToolsButton editor={editor} state={state} />
      </span>
    </div>
  )
}

/** The workspace's short toolbar beside the chat: undo, redo, style, bold, italic, underline, lists. */
export function DockToolbar({ editor }: { editor: Editor }) {
  const state = useToolbarState(editor)
  return (
    <div
      role="toolbar"
      aria-label={t`Formatting`}
      className="flex h-11 shrink-0 items-center gap-px overflow-x-auto border-b border-rule px-3 [scrollbar-width:none]"
    >
      <ToolButton
        label={t`Undo`}
        shortcut="⌘Z"
        disabled={!state.canUndo}
        icon={<Undo2 {...iconProps} />}
        onClick={() => runCommand(editor, undo)}
      />
      <ToolButton
        label={t`Redo`}
        shortcut="⌘⇧Z"
        disabled={!state.canRedo}
        icon={<Redo2 {...iconProps} />}
        onClick={() => runCommand(editor, redo)}
      />
      <ToolDivider />
      <StyleMenu editor={editor} current={state.style} />
      <ToolDivider />
      <ToolButton
        label={t`Bold`}
        shortcut="⌘B"
        active={state.marks.bold}
        icon={<Bold {...iconProps} />}
        onClick={() => runCommand(editor, toggleMark("bold"))}
      />
      <ToolButton
        label={t`Italic`}
        shortcut="⌘I"
        active={state.marks.italic}
        icon={<Italic {...iconProps} />}
        onClick={() => runCommand(editor, toggleMark("italic"))}
      />
      <ToolButton
        label={t`Underline`}
        shortcut="⌘U"
        active={state.marks.underline}
        icon={<Underline {...iconProps} />}
        onClick={() => runCommand(editor, toggleMark("underline"))}
      />
      <ToolDivider />
      <BulletListTool editor={editor} list={state.list} />
      <NumberedListTool editor={editor} list={state.list} />
    </div>
  )
}
