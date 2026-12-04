import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { Link, useNavigate } from "@tanstack/react-router"
import type { Editor } from "@tiptap/core"
import { redo, undo } from "@tiptap/pm/history"
import { selectAll } from "@tiptap/pm/commands"
import { Check, MessageCircle, Star } from "lucide-react"
import { useState } from "react"
import { TEMPLATES, type TemplateId } from "../../../../domain/paper/templates.ts"
import { cx } from "../../../ui/cx.ts"
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuSubmenu,
  MenuSubmenuTrigger,
  MenuTrigger,
} from "../../../ui/menu.tsx"
import { Tooltip } from "../../../ui/tooltip.tsx"
import { Mark } from "../../auth/layout.tsx"
import type { PaperFile } from "../download.ts"
import { RenameInput } from "../rename.tsx"
import {
  type Command,
  clearFormatting,
  setAlign,
  setDesign,
  setNumbering,
  setStyle,
  toggleList,
  toggleMark,
} from "./commands.ts"
import { fitToOnePage } from "./fit-meter.tsx"
import { STYLE_LABELS } from "./style-menu.tsx"
import { runCommand, useToolbarState } from "./toolbar-state.ts"
import { toEditor } from "./tool-button.tsx"
import { ZOOMS } from "./zoom.tsx"

const TEMPLATE_LABELS: Record<TemplateId, string> = {
  classic: t`Classic`,
  modern: t`Modern`,
  compact: t`Compact`,
}

const menuTrigger =
  "rounded-6 px-1.5 py-0.5 text-14 text-ink outline-none hover:bg-chip data-popup-open:bg-selected"

function TopMenu({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Menu>
      <MenuTrigger className={menuTrigger}>{label}</MenuTrigger>
      <MenuPopup finalFocus={toEditor} className="min-w-56">
        {children}
      </MenuPopup>
    </Menu>
  )
}

export type PaperHeaderProps = {
  readonly editor: Editor
  readonly title: string
  readonly coachOpen: boolean
  readonly onCoach: () => void
  readonly favorite: boolean
  readonly zoom: number
  readonly spellcheck: boolean
  readonly onRename: (title: string) => void
  readonly onFavorite: (on: boolean) => void
  readonly onNew: () => void
  readonly onZoom: (zoom: number) => void
  readonly onSpellcheck: (on: boolean) => void
  readonly onDownload: (file: PaperFile) => void
  readonly onPrint: () => void
}

/** W4.16: each file type with the line that says when to pick it. */
function FileChoice({ name, hint }: { name: string; hint: string }) {
  return (
    <span className="flex flex-col">
      <span>{name}</span>
      <span className="text-12 text-ink-muted">{hint}</span>
    </span>
  )
}

/** W4.1's header: the mark, the title and its star, the menus, and the Coach button. */
export function PaperHeader(props: PaperHeaderProps) {
  const { editor, title } = props
  const state = useToolbarState(editor)
  const navigate = useNavigate()
  const [renaming, setRenaming] = useState(false)
  const run = (command: Command) => () => runCommand(editor, command)
  return (
    <header className="flex h-16 shrink-0 items-center gap-3 px-5">
      <Link to="/paper" aria-label={t`Papers`} className="shrink-0">
        <Mark size={24} />
      </Link>
      <div className="flex min-w-0 flex-col">
        <div className="flex min-w-0 items-center gap-2">
          {renaming ? (
            <div className="w-72 text-18">
              <RenameInput
                title={title}
                onDone={(next) => {
                  setRenaming(false)
                  if (next) props.onRename(next)
                }}
              />
            </div>
          ) : (
            <h1 className="min-w-0 truncate text-18 font-normal text-ink">
              <button
                type="button"
                onClick={() => setRenaming(true)}
                className="max-w-full truncate rounded-6 px-0.5 hover:bg-chip"
              >
                {title}
              </button>
            </h1>
          )}
          <Tooltip label={props.favorite ? t`Remove from favorites` : t`Add to favorites`}>
            <button
              type="button"
              aria-label={t`Favorite`}
              aria-pressed={props.favorite}
              onClick={() => props.onFavorite(!props.favorite)}
              className="rounded-6 p-1 text-ink-secondary hover:bg-chip hover:text-ink"
            >
              <Star
                size={16}
                strokeWidth={1.75}
                className={cx(props.favorite && "fill-current")}
                aria-hidden
              />
            </button>
          </Tooltip>
        </div>
        <nav aria-label={t`Menus`} className="-ml-1.5 flex items-center">
          <TopMenu label={t`File`}>
            <MenuItem onClick={props.onNew}>
              <Trans>New</Trans>
            </MenuItem>
            <MenuItem shortcut="⌘O" onClick={() => void navigate({ to: "/paper" })}>
              <Trans>Open</Trans>
            </MenuItem>
            <MenuSubmenu>
              <MenuSubmenuTrigger>
                <Trans>Template</Trans>
              </MenuSubmenuTrigger>
              <MenuPopup finalFocus={toEditor} side="right">
                {TEMPLATES.map((template) => (
                  <MenuItem
                    key={template}
                    icon={template === state.design.template ? <Check size={14} /> : <span />}
                    onClick={run(setDesign({ template }))}
                  >
                    {TEMPLATE_LABELS[template]}
                  </MenuItem>
                ))}
              </MenuPopup>
            </MenuSubmenu>
            <MenuSubmenu>
              <MenuSubmenuTrigger>
                <Trans>Download</Trans>
              </MenuSubmenuTrigger>
              <MenuPopup finalFocus={toEditor} side="right" className="min-w-56">
                <MenuItem className="h-auto! py-1.5" onClick={() => props.onDownload("pdf")}>
                  <FileChoice name="PDF" hint={t`Best for applying`} />
                </MenuItem>
                <MenuItem className="h-auto! py-1.5" onClick={() => props.onDownload("docx")}>
                  <FileChoice name="Word" hint={t`If a form asks for .docx`} />
                </MenuItem>
              </MenuPopup>
            </MenuSubmenu>
            <MenuItem shortcut="⌘P" onClick={props.onPrint}>
              <Trans>Print</Trans>
            </MenuItem>
            <MenuSeparator />
            <MenuItem disabled>
              <Trans>Version history</Trans>
            </MenuItem>
          </TopMenu>
          <TopMenu label={t`Edit`}>
            <MenuItem shortcut="⌘Z" disabled={!state.canUndo} onClick={run(undo)}>
              <Trans>Undo</Trans>
            </MenuItem>
            <MenuItem shortcut="⌘⇧Z" disabled={!state.canRedo} onClick={run(redo)}>
              <Trans>Redo</Trans>
            </MenuItem>
            <MenuSeparator />
            <MenuItem shortcut="⌘A" onClick={run(selectAll)}>
              <Trans>Select all</Trans>
            </MenuItem>
          </TopMenu>
          <TopMenu label={t`View`}>
            <MenuSubmenu>
              <MenuSubmenuTrigger>
                <Trans>Zoom</Trans>
              </MenuSubmenuTrigger>
              <MenuPopup finalFocus={toEditor} side="right">
                {ZOOMS.map((z) => (
                  <MenuItem
                    key={z}
                    icon={z === props.zoom ? <Check size={14} /> : <span />}
                    onClick={() => props.onZoom(z)}
                  >
                    {z}%
                  </MenuItem>
                ))}
              </MenuPopup>
            </MenuSubmenu>
          </TopMenu>
          <TopMenu label={t`Insert`}>
            <MenuItem shortcut="⌘⇧9" onClick={run(toggleList("check"))}>
              <Trans>Checklist</Trans>
            </MenuItem>
            <MenuItem shortcut="⌘⇧8" onClick={run(toggleList("bullet"))}>
              <Trans>Bulleted list</Trans>
            </MenuItem>
            <MenuItem shortcut="⌘⇧7" onClick={run(setNumbering("1."))}>
              <Trans>Numbered list</Trans>
            </MenuItem>
          </TopMenu>
          <TopMenu label={t`Format`}>
            <MenuItem onClick={run(fitToOnePage)}>
              <Trans>Fit to one page</Trans>
            </MenuItem>
            <MenuSeparator />
            <MenuSubmenu>
              <MenuSubmenuTrigger>
                <Trans>Text</Trans>
              </MenuSubmenuTrigger>
              <MenuPopup finalFocus={toEditor} side="right">
                <MenuItem shortcut="⌘B" onClick={run(toggleMark("bold"))}>
                  <Trans>Bold</Trans>
                </MenuItem>
                <MenuItem shortcut="⌘I" onClick={run(toggleMark("italic"))}>
                  <Trans>Italic</Trans>
                </MenuItem>
                <MenuItem shortcut="⌘U" onClick={run(toggleMark("underline"))}>
                  <Trans>Underline</Trans>
                </MenuItem>
                <MenuItem shortcut="⌘⇧X" onClick={run(toggleMark("strike"))}>
                  <Trans>Strikethrough</Trans>
                </MenuItem>
              </MenuPopup>
            </MenuSubmenu>
            <MenuSubmenu>
              <MenuSubmenuTrigger>
                <Trans>Paragraph styles</Trans>
              </MenuSubmenuTrigger>
              <MenuPopup finalFocus={toEditor} side="right">
                {(Object.keys(STYLE_LABELS) as (keyof typeof STYLE_LABELS)[]).map((style) => (
                  <MenuItem key={style} onClick={run(setStyle(style))}>
                    {STYLE_LABELS[style]}
                  </MenuItem>
                ))}
              </MenuPopup>
            </MenuSubmenu>
            <MenuSubmenu>
              <MenuSubmenuTrigger>
                <Trans>Align</Trans>
              </MenuSubmenuTrigger>
              <MenuPopup finalFocus={toEditor} side="right">
                <MenuItem shortcut="⌘⇧L" onClick={run(setAlign("left"))}>
                  <Trans>Left</Trans>
                </MenuItem>
                <MenuItem shortcut="⌘⇧E" onClick={run(setAlign("center"))}>
                  <Trans>Center</Trans>
                </MenuItem>
                <MenuItem shortcut="⌘⇧R" onClick={run(setAlign("right"))}>
                  <Trans>Right</Trans>
                </MenuItem>
                <MenuItem shortcut="⌘⇧J" onClick={run(setAlign("justify"))}>
                  <Trans>Justified</Trans>
                </MenuItem>
              </MenuPopup>
            </MenuSubmenu>
            <MenuSeparator />
            <MenuItem shortcut="⌘\" onClick={run(clearFormatting)}>
              <Trans>Clear formatting</Trans>
            </MenuItem>
          </TopMenu>
          <TopMenu label={t`Tools`}>
            <MenuItem
              icon={props.spellcheck ? <Check size={14} /> : <span />}
              onClick={() => props.onSpellcheck(!props.spellcheck)}
            >
              <Trans>Spelling</Trans>
            </MenuItem>
          </TopMenu>
          <TopMenu label={t`Coach`}>
            <MenuItem onClick={props.onCoach}>
              <Trans>Ask Coach</Trans>
            </MenuItem>
          </TopMenu>
        </nav>
      </div>
      <Tooltip label={t`Coach`}>
        <button
          type="button"
          aria-label={t`Coach`}
          aria-pressed={props.coachOpen}
          onClick={props.onCoach}
          className="ml-auto inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-line bg-card text-ink shadow-card transition-[background-color,color,transform] duration-150 ease-micro active:scale-[0.96] aria-pressed:border-action aria-pressed:bg-action aria-pressed:text-ink-on-dark motion-reduce:active:scale-100"
        >
          <MessageCircle size={18} strokeWidth={1.75} aria-hidden />
        </button>
      </Tooltip>
    </header>
  )
}
