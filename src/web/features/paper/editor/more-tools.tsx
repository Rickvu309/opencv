import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import type { Editor } from "@tiptap/core"
import {
  ArrowUpDown,
  EllipsisVertical,
  Image,
  Link,
  ListIndentDecrease,
  ListIndentIncrease,
  MessageSquarePlus,
  RemoveFormatting,
} from "lucide-react"
import { useState } from "react"
import { SPACINGS, type Spacing } from "../../../../domain/paper/schema.ts"
import { Button } from "../../../ui/button.tsx"
import { Input } from "../../../ui/input.tsx"
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../../../ui/menu.tsx"
import { Popover, PopoverPopup, PopoverTrigger } from "../../../ui/popover.tsx"
import { AlignTool } from "./align.tsx"
import { clearFormatting, indent, setMark, setSpacing } from "./commands.ts"
import { BulletListTool, CheckListTool, NumberedListTool } from "./list-styles.tsx"
import { ToolButton, ToolDivider, iconProps, toEditor } from "./tool-button.tsx"
import { runCommand, type ToolbarState } from "./toolbar-state.ts"

const SPACING_LABELS: Record<Spacing, string> = {
  1: t`Single`,
  1.15: "1.15",
  1.5: "1.5",
  2: t`Double`,
}

/** A link needs a scheme a CV reader can open. A bare address gets https. */
export function linkHref(raw: string): string | null {
  const value = raw.trim()
  if (!value) return null
  const href = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`
  return /^(https?:\/\/|mailto:|tel:)/i.test(href) ? href : null
}

function LinkTool({ editor, state }: { editor: Editor; state: ToolbarState }) {
  const [href, setHref] = useState("")
  const apply = () => {
    const value = linkHref(href)
    if (value) runCommand(editor, setMark("link", { href: value }))
  }
  return (
    <Popover onOpenChange={(open) => open && setHref("")}>
      <PopoverTrigger
        disabled={state.empty}
        render={
          <ToolButton
            label={t`Insert link`}
            active={state.marks.link}
            icon={<Link {...iconProps} />}
          />
        }
      />
      <PopoverPopup finalFocus={toEditor} className="flex w-80 flex-col gap-2 p-3">
        <Input
          aria-label={t`Link`}
          placeholder={t`Paste a link`}
          value={href}
          onChange={(e) => setHref(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") apply()
          }}
        />
        <div className="flex justify-end gap-2">
          {state.marks.link && (
            <Button
              size="sm"
              variant="text"
              onClick={() => runCommand(editor, setMark("link", null))}
            >
              <Trans>Remove link</Trans>
            </Button>
          )}
          <Button size="sm" variant="dark" disabled={!linkHref(href)} onClick={apply}>
            <Trans>Apply</Trans>
          </Button>
        </div>
      </PopoverPopup>
    </Popover>
  )
}

function SpacingMenu({ editor, current }: { editor: Editor; current: Spacing }) {
  return (
    <Menu>
      <MenuTrigger
        render={<ToolButton label={t`Line spacing`} icon={<ArrowUpDown {...iconProps} />} />}
      />
      <MenuPopup finalFocus={toEditor} className="min-w-36">
        {SPACINGS.map((spacing) => (
          <MenuItem
            key={spacing}
            className={spacing === current ? "bg-chip" : ""}
            onClick={() => runCommand(editor, setSpacing(spacing))}
          >
            {SPACING_LABELS[spacing]}
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  )
}

/** W4.5's second row: insert, paragraph and list tools. */
export function MoreTools({ editor, state }: { editor: Editor; state: ToolbarState }) {
  return (
    <>
      <LinkTool editor={editor} state={state} />
      <ToolButton label={t`Comment`} disabled icon={<MessageSquarePlus {...iconProps} />} />
      <ToolButton label={t`Insert image`} disabled icon={<Image {...iconProps} />} />
      <ToolDivider />
      <AlignTool editor={editor} current={state.align} />
      <SpacingMenu editor={editor} current={state.spacing} />
      <CheckListTool editor={editor} list={state.list} />
      <BulletListTool editor={editor} list={state.list} />
      <NumberedListTool editor={editor} list={state.list} />
      <ToolButton
        label={t`Decrease indent`}
        shortcut="⌘["
        icon={<ListIndentDecrease {...iconProps} />}
        onClick={() => runCommand(editor, indent(-1))}
      />
      <ToolButton
        label={t`Increase indent`}
        shortcut="⌘]"
        icon={<ListIndentIncrease {...iconProps} />}
        onClick={() => runCommand(editor, indent(1))}
      />
      <ToolButton
        label={t`Clear formatting`}
        shortcut="⌘\"
        icon={<RemoveFormatting {...iconProps} />}
        onClick={() => runCommand(editor, clearFormatting)}
      />
    </>
  )
}

/** Below the wide breakpoint the second row folds behind ⋮, as on W4.5. */
export function MoreToolsButton({ editor, state }: { editor: Editor; state: ToolbarState }) {
  return (
    <Popover>
      <PopoverTrigger
        render={<ToolButton label={t`More tools`} icon={<EllipsisVertical {...iconProps} />} />}
      />
      <PopoverPopup
        finalFocus={toEditor}
        className="flex w-auto items-center gap-0.5 rounded-full px-3 py-1.5"
      >
        <MoreTools editor={editor} state={state} />
      </PopoverPopup>
    </Popover>
  )
}
