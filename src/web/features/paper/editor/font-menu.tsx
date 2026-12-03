import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import type { Editor } from "@tiptap/core"
import { Check, ChevronDown } from "lucide-react"
import { useState } from "react"
import { FontId } from "../../../../domain/paper/templates.ts"
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../../../ui/menu.tsx"
import { FONT_FACES, FONT_MENU } from "../../../ui/fonts/fonts.ts"
import { setDesign } from "./commands.ts"
import { runCommand } from "./toolbar-state.ts"
import { toEditor } from "./tool-button.tsx"

const RECENT_KEY = "opencv.recentFonts"
const RECENT_MAX = 5

function readRecent(): FontId[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]")
    return Array.isArray(raw)
      ? raw.filter((f) => FontId.safeParse(f).success).slice(0, RECENT_MAX)
      : []
  } catch {
    return []
  }
}

function FontRow({
  font,
  current,
  onPick,
}: {
  font: FontId
  current: FontId
  onPick: (f: FontId) => void
}) {
  const face = FONT_FACES[font]
  return (
    <MenuItem onClick={() => onPick(font)} icon={font === current ? <Check size={14} /> : <span />}>
      <span style={{ fontFamily: `"${face.family}"` }} className="text-[15px]">
        {face.label}
      </span>
    </MenuItem>
  )
}

/** W4.7. Every face is open and covers Vietnamese; proprietary names show their lookalike. */
export function FontMenu({ editor, current }: { editor: Editor; current: FontId }) {
  const [recent, setRecent] = useState(readRecent)
  const pick = (font: FontId) => {
    runCommand(editor, setDesign({ font }))
    const next = [font, ...recent.filter((f) => f !== font)].slice(0, RECENT_MAX)
    setRecent(next)
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next))
    } catch {
      // Recent fonts are a convenience; the menu works without them.
    }
  }
  return (
    <Menu>
      <MenuTrigger
        aria-label={t`Font`}
        onMouseDown={(e) => e.preventDefault()}
        className="inline-flex h-8 w-[104px] shrink-0 items-center justify-between gap-1 rounded-6 px-2 text-14 text-ink hover:bg-chip data-popup-open:bg-selected"
      >
        <span className="truncate">{FONT_FACES[current].label}</span>
        <ChevronDown size={14} aria-hidden className="shrink-0 text-ink-secondary" />
      </MenuTrigger>
      <MenuPopup finalFocus={toEditor} className="max-h-[420px] min-w-56 overflow-y-auto">
        {recent.length > 0 && (
          <>
            <div className="px-2 pt-1.5 pb-1 text-[11.5px] font-semibold tracking-wide text-ink-meta">
              <Trans>RECENT</Trans>
            </div>
            {recent.map((font) => (
              <FontRow key={`recent-${font}`} font={font} current={current} onPick={pick} />
            ))}
            <MenuSeparator />
          </>
        )}
        {FONT_MENU.map((font) => (
          <FontRow key={font} font={font} current={current} onPick={pick} />
        ))}
      </MenuPopup>
    </Menu>
  )
}
