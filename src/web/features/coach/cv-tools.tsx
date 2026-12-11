import { t } from "@lingui/core/macro"
import { Check, FileText, FolderOpen, Plus } from "lucide-react"
import { useState } from "react"
import { WRITING_LENGTHS, type WritingLength } from "../../../domain/coach/writing.ts"
import type { UserId } from "../../../domain/ids.ts"
import { TEMPLATES, type TemplateId } from "../../../domain/paper/templates.ts"
import { templateLabel } from "../../i18n/paper.ts"
import { cx } from "../../ui/cx.ts"
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../../ui/menu.tsx"
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover.tsx"
import { Select } from "../../ui/select.tsx"
import { Switch } from "../../ui/switch.tsx"
import { usePapers } from "../paper/library.tsx"
import { useMe } from "./api.ts"

/** Which CV a message writes: a new one made on send, or one the person already has. */
export type CvChoice =
  | { readonly kind: "new" }
  | { readonly kind: "paper"; readonly id: string; readonly title: string }

/** The composer's Document writing settings, kept in this browser. */
export type WritingSettings = {
  readonly on: boolean
  readonly length: WritingLength
  readonly template: TemplateId
}

const WRITING_KEY = "opencv.writing"
const DEFAULT_WRITING: WritingSettings = { on: true, length: "one-page", template: "classic" }

function readWriting(): WritingSettings {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(WRITING_KEY) ?? "null")
    if (typeof raw !== "object" || raw === null) return DEFAULT_WRITING
    const r = raw as Record<string, unknown>
    return {
      on: typeof r.on === "boolean" ? r.on : DEFAULT_WRITING.on,
      length: WRITING_LENGTHS.find((l) => l === r.length) ?? DEFAULT_WRITING.length,
      template: TEMPLATES.find((id) => id === r.template) ?? DEFAULT_WRITING.template,
    }
  } catch {
    return DEFAULT_WRITING
  }
}

export function useWritingSettings(): [WritingSettings, (next: WritingSettings) => void] {
  const [settings, setSettings] = useState(readWriting)
  return [
    settings,
    (next) => {
      setSettings(next)
      try {
        localStorage.setItem(WRITING_KEY, JSON.stringify(next))
      } catch {}
    },
  ]
}

export function lengthLabel(length: WritingLength): string {
  return length === "two-pages" ? t`Two pages` : t`One page`
}

const toolButton =
  "inline-flex h-[30px] items-center gap-1.5 rounded-8 px-2 text-13 font-medium text-ink-body transition-colors duration-150 ease-micro hover:bg-chip data-popup-open:bg-chip disabled:pointer-events-none disabled:opacity-50"

/** The folder button: Your CVs, New CV, the person's CVs, then Upload a CV. */
export function CvPicker({
  choice,
  onChoose,
  onUpload,
  disabled,
}: {
  choice: CvChoice
  onChoose: (next: CvChoice) => void
  onUpload: () => void
  disabled?: boolean
}) {
  const me = useMe()
  const papers = usePapers(me.id as UserId)
  const cvs = (papers.data ?? []).filter((p) => p.kind === "cv")
  const mark = (on: boolean) =>
    on ? <Check size={16} strokeWidth={1.75} aria-hidden /> : <span className="size-4" />
  return (
    <Menu>
      <MenuTrigger
        aria-label={choice.kind === "paper" ? t`CV: ${choice.title}` : t`Choose a CV`}
        disabled={disabled}
        className={cx(toolButton, choice.kind === "new" && "w-[30px] justify-center px-0")}
      >
        <FolderOpen size={16} strokeWidth={1.75} aria-hidden className="shrink-0 text-ink-meta" />
        {choice.kind === "paper" && <span className="max-w-40 truncate">{choice.title}</span>}
      </MenuTrigger>
      <MenuPopup side="top" className="w-[280px] p-1.5">
        <p className="flex h-7 items-center px-3 text-12 font-medium text-ink-muted">{t`Your CVs`}</p>
        <MenuItem icon={mark(choice.kind === "new")} onClick={() => onChoose({ kind: "new" })}>
          <span className="font-medium">{t`New CV`}</span>
        </MenuItem>
        <div className="max-h-60 overflow-y-auto">
          {cvs.map((cv) => (
            <MenuItem
              key={cv.id}
              icon={mark(choice.kind === "paper" && choice.id === cv.id)}
              onClick={() => onChoose({ kind: "paper", id: cv.id, title: cv.title })}
            >
              <span className="truncate">{cv.title}</span>
            </MenuItem>
          ))}
        </div>
        <MenuSeparator />
        <MenuItem icon={<Plus size={16} strokeWidth={1.75} aria-hidden />} onClick={onUpload}>
          {t`Upload a CV`}
        </MenuItem>
      </MenuPopup>
    </Menu>
  )
}

/** The Writing chip and its settings: Document writing on or off, Length, Template. */
export function WritingButton({
  settings,
  onChange,
  disabled,
}: {
  settings: WritingSettings
  onChange: (next: WritingSettings) => void
  disabled?: boolean
}) {
  return (
    <Popover>
      <PopoverTrigger className={toolButton} disabled={disabled}>
        <FileText size={16} strokeWidth={1.75} aria-hidden className="text-ink-meta" />
        {t`Writing`}
        <span
          className={cx(
            "inline-flex h-[18px] items-center rounded-[5px] px-1.5 text-10 font-semibold tracking-[0.3px]",
            settings.on ? "bg-brand-tint text-brand-ink" : "bg-chip text-ink-muted",
          )}
        >
          {settings.on ? t`ON` : t`OFF`}
        </span>
      </PopoverTrigger>
      <PopoverPopup side="top" className="w-[300px] rounded-12 p-4">
        <label className="flex items-center justify-between gap-3">
          <span className="text-14 font-semibold text-ink">{t`Document writing`}</span>
          <Switch checked={settings.on} onCheckedChange={(on) => onChange({ ...settings, on })} />
        </label>
        <div className="my-3.5 h-px bg-rule" />
        <div className={cx("flex flex-col gap-3", !settings.on && "opacity-50")}>
          <div className="flex flex-col gap-1.5">
            <span className="text-12 font-medium text-ink-muted">{t`Length`}</span>
            <Select
              aria-label={t`Length`}
              disabled={!settings.on}
              options={WRITING_LENGTHS.map((l) => ({ value: l, label: lengthLabel(l) }))}
              value={settings.length}
              onValueChange={(v) => {
                const length = WRITING_LENGTHS.find((l) => l === v)
                if (length) onChange({ ...settings, length })
              }}
              className="h-10 w-full rounded-10 px-3.5 text-14"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-12 font-medium text-ink-muted">{t`Template`}</span>
            <Select
              aria-label={t`Template`}
              disabled={!settings.on}
              options={TEMPLATES.map((id) => ({ value: id, label: templateLabel(id) }))}
              value={settings.template}
              onValueChange={(v) => {
                const template = TEMPLATES.find((id) => id === v)
                if (template) onChange({ ...settings, template })
              }}
              className="h-10 w-full rounded-10 px-3.5 text-14"
            />
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  )
}
