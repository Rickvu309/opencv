import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { useNavigate } from "@tanstack/react-router"
import type { Editor } from "@tiptap/core"
import { selectAll } from "@tiptap/pm/commands"
import { redo, undo } from "@tiptap/pm/history"
import {
  ALargeSmall,
  Bold,
  Check,
  ChevronLeft,
  Download,
  Ellipsis,
  FilePlus,
  FolderOpen,
  Italic,
  List,
  type LucideIcon,
  MessageCircle,
  Printer,
  Redo2,
  TextSelect,
  Underline,
  Undo2,
} from "lucide-react"
import { type ReactNode, useState } from "react"
import { PARAGRAPH_STYLES } from "../../../../domain/paper/schema.ts"
import { TEMPLATES, type TemplateId } from "../../../../domain/paper/templates.ts"
import { COACH } from "../../../i18n/coach.ts"
import { HrefLink } from "../../../shell/nav-item.tsx"
import { cx } from "../../../ui/cx.ts"
import { Sheet, SheetPopup, SheetTrigger } from "../../../ui/sheet.tsx"
import type { PaperFile } from "../download.ts"
import { RenameInput } from "../rename.tsx"
import { type Command, setDesign, setStyle, toggleList, toggleMark } from "./commands.ts"
import { ROW_CLASS, STYLE_LABELS } from "./style-menu.tsx"
import { runCommand, useToolbarState } from "./toolbar-state.ts"
import { toEditor } from "./tool-button.tsx"
import type { PaperView } from "./view.ts"

const TEMPLATE_LABELS: Record<TemplateId, string> = {
  classic: t`Classic`,
  modern: t`Modern`,
  compact: t`Compact`,
}

const VIEW_LABELS: Record<PaperView, string> = { write: t`Write`, page: t`Page` }

/** Runs a command without moving focus, for a sheet that hands focus back on its own. */
function apply(editor: Editor, command: Command): void {
  command(editor.view.state, editor.view.dispatch, editor.view)
}

/** Every pressable on the phone bars darkens the moment a finger lands. */
const press =
  "transition-[background-color,color] duration-(--duration-micro) ease-micro active:bg-pressed"

/** Write and Page, as one segmented control; the white thumb slides to the chosen view. */
function ViewSwitch({ view, onView }: { view: PaperView; onView: (view: PaperView) => void }) {
  return (
    <div
      role="group"
      aria-label={t`View`}
      className="relative grid shrink-0 grid-cols-2 rounded-10 bg-chip p-0.5"
    >
      <span
        aria-hidden
        className={cx(
          "absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] rounded-8 bg-card shadow-card",
          "transition-transform duration-(--duration-micro) ease-micro motion-reduce:transition-none",
          view === "page" && "translate-x-full",
        )}
      />
      {(["write", "page"] as const).map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={view === v}
          onClick={() => onView(v)}
          className="relative h-9 min-w-14 rounded-8 px-3 text-14 font-medium text-ink-secondary transition-colors duration-(--duration-micro) ease-micro aria-pressed:text-ink"
        >
          {VIEW_LABELS[v]}
        </button>
      ))}
    </div>
  )
}

function SheetGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col pb-1">
      <p aria-hidden className="px-3 pt-2 pb-1 text-13 font-medium text-ink-muted">
        {label}
      </p>
      {children}
    </div>
  )
}

function SheetRow({
  icon: Icon,
  hint,
  pressed,
  disabled,
  onClick,
  children,
}: {
  icon: LucideIcon | null
  hint?: string
  pressed?: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      {...(pressed === undefined ? {} : { "aria-pressed": pressed })}
      onClick={onClick}
      className={cx(
        "flex min-h-12 w-full items-center gap-3 rounded-10 px-3 py-1.5 text-start text-15 text-ink",
        "disabled:text-ink-muted",
        press,
      )}
    >
      {Icon ? (
        <Icon size={18} strokeWidth={1.75} aria-hidden className="shrink-0 text-ink-secondary" />
      ) : (
        <span aria-hidden className="size-[18px] shrink-0" />
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span>{children}</span>
        {hint && <span className="text-13 text-ink-muted">{hint}</span>}
      </span>
      {pressed && <Check size={18} strokeWidth={2} aria-hidden className="shrink-0 text-ink" />}
    </button>
  )
}

export type PhoneHeaderProps = {
  readonly editor: Editor
  readonly title: string
  readonly view: PaperView
  readonly onView: (view: PaperView) => void
  readonly onRename: (title: string) => void
  readonly onNew: () => void
  readonly onDownload: (file: PaperFile) => void
  readonly onPrint: () => void
  readonly onCoach: () => void
}

/**
 * The editor's bar on a phone: back to the Papers, the title (tap to rename), Write or Page,
 * and More, which holds the desktop's File, Edit and Coach menus as one sheet.
 */
export function PhoneHeader(props: PhoneHeaderProps) {
  const { editor } = props
  const state = useToolbarState(editor)
  const navigate = useNavigate()
  const [renaming, setRenaming] = useState(false)
  const [more, setMore] = useState(false)
  /** Closes the sheet first, so the action's toast or page lands on the editor. */
  const pick = (action: () => void) => () => {
    setMore(false)
    action()
  }
  return (
    <header className="flex h-13 shrink-0 items-center gap-1 border-b border-rule px-1">
      <HrefLink
        href="/paper"
        aria-label={t`Back to Papers`}
        className={cx(
          "inline-flex size-11 shrink-0 items-center justify-center rounded-10 text-ink-secondary select-none",
          press,
        )}
      >
        <ChevronLeft size={22} strokeWidth={1.75} aria-hidden />
      </HrefLink>
      <h1 className="min-w-0 flex-1 text-16 font-semibold text-ink">
        {renaming ? (
          <RenameInput
            title={props.title}
            onDone={(next) => {
              setRenaming(false)
              if (next) props.onRename(next)
            }}
          />
        ) : (
          <button
            type="button"
            aria-label={t`Rename ${props.title}`}
            onClick={() => setRenaming(true)}
            className="flex h-11 max-w-full items-center rounded-8 px-1"
          >
            <span className="truncate">{props.title}</span>
          </button>
        )}
      </h1>
      <ViewSwitch view={props.view} onView={props.onView} />
      <Sheet open={more} onOpenChange={setMore}>
        <SheetTrigger
          aria-label={t`More`}
          className={cx(
            "inline-flex size-11 shrink-0 items-center justify-center rounded-10 text-ink-secondary",
            press,
          )}
        >
          <Ellipsis size={20} strokeWidth={1.75} aria-hidden />
        </SheetTrigger>
        <SheetPopup title={props.title}>
          <SheetGroup label={t`File`}>
            <SheetRow icon={FilePlus} onClick={pick(props.onNew)}>
              <Trans>New</Trans>
            </SheetRow>
            <SheetRow icon={FolderOpen} onClick={pick(() => void navigate({ to: "/paper" }))}>
              <Trans>Open</Trans>
            </SheetRow>
            <SheetRow
              icon={Download}
              hint={t`Best for applying`}
              onClick={pick(() => props.onDownload("pdf"))}
            >
              <Trans>Download PDF</Trans>
            </SheetRow>
            <SheetRow
              icon={Download}
              hint={t`If a form asks for .docx`}
              onClick={pick(() => props.onDownload("docx"))}
            >
              <Trans>Download Word</Trans>
            </SheetRow>
            <SheetRow icon={Printer} onClick={pick(props.onPrint)}>
              <Trans>Print</Trans>
            </SheetRow>
          </SheetGroup>
          <SheetGroup label={t`Template`}>
            {TEMPLATES.map((template) => (
              <SheetRow
                key={template}
                icon={null}
                pressed={template === state.design.template}
                onClick={pick(() => apply(editor, setDesign({ template })))}
              >
                {TEMPLATE_LABELS[template]}
              </SheetRow>
            ))}
          </SheetGroup>
          <SheetGroup label={t`Edit`}>
            <SheetRow
              icon={Undo2}
              disabled={!state.canUndo}
              onClick={pick(() => apply(editor, undo))}
            >
              <Trans>Undo</Trans>
            </SheetRow>
            <SheetRow
              icon={Redo2}
              disabled={!state.canRedo}
              onClick={pick(() => apply(editor, redo))}
            >
              <Trans>Redo</Trans>
            </SheetRow>
            <SheetRow icon={TextSelect} onClick={pick(() => runCommand(editor, selectAll))}>
              <Trans>Select all</Trans>
            </SheetRow>
          </SheetGroup>
          <SheetGroup label={t`Coach`}>
            <SheetRow icon={MessageCircle} onClick={pick(props.onCoach)}>
              {COACH.askCoach}
            </SheetRow>
          </SheetGroup>
        </SheetPopup>
      </Sheet>
    </header>
  )
}

const toolClass =
  "inline-flex h-11 min-w-10 flex-1 basis-0 items-center justify-center rounded-10 text-ink-secondary"

function PhoneTool({
  label,
  icon: Icon,
  active,
  disabled,
  onClick,
}: {
  label: string
  icon: LucideIcon
  active?: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      {...(active === undefined ? {} : { "aria-pressed": active })}
      // Keeps the caret, and the keyboard, in the text.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cx(
        toolClass,
        "aria-pressed:bg-selected aria-pressed:text-ink disabled:text-ink-muted/60",
        press,
      )}
    >
      <Icon size={20} strokeWidth={1.75} aria-hidden />
    </button>
  )
}

/** The block style, as the desktop's style menu lists it: each row in its own size. */
function StyleSheet({ editor }: { editor: Editor }) {
  const state = useToolbarState(editor)
  const [open, setOpen] = useState(false)
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        aria-label={t`Text style`}
        onMouseDown={(e) => e.preventDefault()}
        className={cx(toolClass, press)}
      >
        <ALargeSmall size={20} strokeWidth={1.75} aria-hidden />
      </SheetTrigger>
      <SheetPopup title={t`Text style`} finalFocus={toEditor}>
        {PARAGRAPH_STYLES.map((style) => (
          <button
            key={style}
            type="button"
            aria-pressed={style === state.style}
            onClick={() => {
              setOpen(false)
              apply(editor, setStyle(style))
            }}
            className={cx(
              "flex min-h-12 w-full items-center gap-3 rounded-10 px-3 py-1 text-start text-ink",
              ROW_CLASS[style],
              press,
            )}
          >
            <span className="min-w-0 flex-1">{STYLE_LABELS[style]}</span>
            {style === state.style && (
              <Check size={18} strokeWidth={2} aria-hidden className="shrink-0 text-ink" />
            )}
          </button>
        ))}
      </SheetPopup>
    </Sheet>
  )
}

/**
 * The phone's formatting bar under the text: undo, the marks, a bulleted list, the block style
 * and Ask Coach. `keyboard` is the px an iPhone keyboard covers, so the bar rides above it.
 */
export function PhoneToolbar({
  editor,
  keyboard,
  onCoach,
}: {
  editor: Editor
  keyboard: number
  onCoach: () => void
}) {
  const state = useToolbarState(editor)
  const run = (command: Command) => () => runCommand(editor, command)
  return (
    <div
      role="toolbar"
      aria-label={t`Formatting`}
      style={keyboard > 0 ? { marginBottom: keyboard } : undefined}
      className={cx(
        "flex shrink-0 items-center gap-0.5 border-t-[0.5px] border-line bg-panel px-2 pt-1.5",
        keyboard > 0 ? "pb-1.5" : "pb-[calc(6px+env(safe-area-inset-bottom,0px))]",
      )}
    >
      <PhoneTool label={t`Undo`} icon={Undo2} disabled={!state.canUndo} onClick={run(undo)} />
      <PhoneTool
        label={t`Bold`}
        icon={Bold}
        active={state.marks.bold}
        onClick={run(toggleMark("bold"))}
      />
      <PhoneTool
        label={t`Italic`}
        icon={Italic}
        active={state.marks.italic}
        onClick={run(toggleMark("italic"))}
      />
      <PhoneTool
        label={t`Underline`}
        icon={Underline}
        active={state.marks.underline}
        onClick={run(toggleMark("underline"))}
      />
      <PhoneTool
        label={t`Bulleted list`}
        icon={List}
        active={state.list?.style === "bullet"}
        onClick={run(toggleList("bullet"))}
      />
      <StyleSheet editor={editor} />
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onCoach}
        className={cx(
          "ml-1 inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-14 font-semibold whitespace-nowrap text-action",
          "bg-linear-to-r from-accent-from via-accent-via to-accent-to shadow-accent",
          "transition-[filter,scale] duration-(--duration-micro) ease-micro active:scale-[0.97] active:brightness-[0.97] motion-reduce:active:scale-100",
        )}
      >
        <MessageCircle size={16} strokeWidth={1.75} aria-hidden />
        {COACH.askCoach}
      </button>
    </div>
  )
}
