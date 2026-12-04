import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import type { Editor } from "@tiptap/core"
import { ChevronDown } from "lucide-react"
import { PARAGRAPH_STYLES, type ParagraphStyle } from "../../../../domain/paper/schema.ts"
import { cx } from "../../../ui/cx.ts"
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSubmenu,
  MenuSubmenuTrigger,
  MenuTrigger,
} from "../../../ui/menu.tsx"
import { setStyle } from "./commands.ts"
import { runCommand } from "./toolbar-state.ts"
import { toEditor } from "./tool-button.tsx"

export const STYLE_LABELS: Record<ParagraphStyle, string> = {
  normal: t`Normal text`,
  title: t`Title`,
  subtitle: t`Subtitle`,
  h1: t`Heading 1`,
  h2: t`Heading 2`,
  h3: t`Heading 3`,
}

/** W4.6: each row in its own size, as it renders on the sheet. */
export const ROW_CLASS: Record<ParagraphStyle, string> = {
  normal: "text-[15px]",
  title: "text-[30px] leading-tight",
  subtitle: "text-[18px] text-ink-meta",
  h1: "text-[24px] font-semibold",
  h2: "text-[19px] font-semibold",
  h3: "text-[17px] font-semibold text-ink-body",
}

export function StyleMenu({ editor, current }: { editor: Editor; current: ParagraphStyle | null }) {
  return (
    <Menu>
      <MenuTrigger
        aria-label={t`Text style`}
        onMouseDown={(e) => e.preventDefault()}
        className="inline-flex h-8 min-w-[118px] shrink-0 items-center justify-between gap-1 whitespace-nowrap rounded-6 px-2 text-14 text-ink hover:bg-chip data-popup-open:bg-selected"
      >
        {STYLE_LABELS[current ?? "normal"]}
        <ChevronDown size={14} aria-hidden className="text-ink-secondary" />
      </MenuTrigger>
      <MenuPopup finalFocus={toEditor} className="min-w-64">
        {PARAGRAPH_STYLES.map((style) => (
          <MenuItem
            key={style}
            className={cx("h-auto min-h-8 py-1", ROW_CLASS[style], style === current && "bg-chip")}
            onClick={() => runCommand(editor, setStyle(style))}
          >
            {STYLE_LABELS[style]}
          </MenuItem>
        ))}
        <MenuSubmenu>
          <MenuSubmenuTrigger>
            <Trans>Options</Trans>
          </MenuSubmenuTrigger>
          <MenuPopup finalFocus={toEditor} side="right">
            <MenuItem shortcut="⌘⌥0" onClick={() => runCommand(editor, setStyle("normal"))}>
              <Trans>Apply ‘Normal text’</Trans>
            </MenuItem>
          </MenuPopup>
        </MenuSubmenu>
      </MenuPopup>
    </Menu>
  )
}
