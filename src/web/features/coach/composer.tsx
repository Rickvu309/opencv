import { t } from "@lingui/core/macro"
import {
  ArrowUp,
  Briefcase,
  Check,
  FileText,
  Link2,
  Mail,
  Paperclip,
  Plus,
  Square,
} from "lucide-react"
import { type ReactNode, type Ref, useEffect, useRef, useState } from "react"
import { COACH, uploadingLine } from "../../i18n/coach.ts"
import { useCompact } from "../../lib/compact.ts"
import { cx } from "../../ui/cx.ts"
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuSubmenu,
  MenuSubmenuTrigger,
  MenuTrigger,
} from "../../ui/menu.tsx"
import { Sheet, SheetPopup, SheetTrigger } from "../../ui/sheet.tsx"
import { toast } from "../../ui/toast.tsx"
import { type FileChip, uploadFile } from "./api.ts"
import { FileChipView } from "./file-chip.tsx"

/**
 * working: a Run works, so send is Stop until there is text (W2.5). answer: a Question
 * waits (W2.9). limit: the Weekly limit is reached (W2.6).
 */
export type ComposerMode = "idle" | "working" | "answer" | "limit"

export type ComposerSubmit = { text: string; fileIds: string[] }

type Attached = {
  key: string
  name: string
  mediaType: string
  progress: number | null
  chip: FileChip | null
  preview: string | null
  abort: () => void
}

export type ComposerProps = {
  text: string
  onText: (text: string) => void
  /** Resolves true when the message was taken, which clears the files. */
  onSubmit: (input: ComposerSubmit) => Promise<boolean>
  onStop?: () => void
  mode?: ComposerMode
  placeholder?: string
  /** The limit-mode line, "Coach is back Monday". */
  backLine?: string
  /** Sits on top of the dock, as the W2.6 cap notice does. */
  notice?: ReactNode
  inputRef?: Ref<HTMLTextAreaElement>
  autoFocus?: boolean
  /** Context the message carries, such as a Paper, a job or the selected text, shown as chips. */
  chips?: ReactNode
  /** The W2.4 attach menu. Without it, the attach button opens the file picker. */
  attach?: AttachMenu
  /** Controls at the start of the dock's bottom row, such as the CV picker and Writing. */
  tools?: ReactNode
}

export type AttachPaper = { readonly id: string; readonly title: string; readonly kind: string }
export type AttachJob = { readonly number: number; readonly label: string }

export type AttachMenu = {
  readonly papers: readonly AttachPaper[]
  readonly jobs: readonly AttachJob[]
  readonly chosen: readonly string[]
  onPaper(paper: AttachPaper): void
  onJob(job: AttachJob): void
}

const ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.docx,.txt"

/** The W2.1 dock: attach, file chips, text and the send circle. */
export function Composer({
  text,
  onText,
  onSubmit,
  onStop,
  mode = "idle",
  placeholder = COACH.placeholder,
  backLine = t`Coach is back Monday`,
  notice,
  inputRef,
  autoFocus,
  chips,
  attach: attachMenu,
  tools,
}: ComposerProps) {
  const [files, setFiles] = useState<Attached[]>([])
  const [sending, setSending] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const filesRef = useRef(files)
  useEffect(() => {
    filesRef.current = files
  })

  useEffect(
    () => () => {
      for (const f of filesRef.current) {
        f.abort()
        if (f.preview) URL.revokeObjectURL(f.preview)
      }
    },
    [],
  )

  const limit = mode === "limit"
  const uploading = files.filter((f) => f.progress !== null).length
  const hasContent = text.trim().length > 0 || (mode !== "answer" && files.length > 0)
  const showStop = mode === "working" && !hasContent
  const canSend = !limit && !sending && uploading === 0 && hasContent

  const patch = (key: string, change: Partial<Attached>) =>
    setFiles((all) => all.map((f) => (f.key === key ? { ...f, ...change } : f)))

  const remove = (key: string) => {
    const gone = filesRef.current.find((f) => f.key === key)
    gone?.abort()
    if (gone?.preview) URL.revokeObjectURL(gone.preview)
    setFiles((all) => all.filter((f) => f.key !== key))
  }

  const attach = (list: FileList | null) => {
    for (const file of Array.from(list ?? [])) {
      const key = crypto.randomUUID()
      const upload = uploadFile(file, (progress) => patch(key, { progress }))
      const preview = file.type.startsWith("image/") ? URL.createObjectURL(file) : null
      setFiles((all) => [
        ...all,
        {
          key,
          name: file.name,
          mediaType: file.type,
          progress: 0,
          chip: null,
          preview,
          abort: upload.abort,
        },
      ])
      upload.promise.then(
        (chip) => patch(key, { chip, progress: null, mediaType: chip.mediaType }),
        (error: Error) => {
          if (error.message === "aborted") return
          remove(key)
          toast(
            error.message === "too_large"
              ? COACH.uploadTooLarge(file.name)
              : error.message === "unsupported"
                ? COACH.uploadUnsupported(file.name)
                : COACH.uploadFailed(file.name),
          )
        },
      )
    }
  }

  const submit = async () => {
    if (!canSend) return
    setSending(true)
    try {
      const fileIds = mode === "answer" ? [] : files.flatMap((f) => (f.chip ? [f.chip.id] : []))
      const taken = await onSubmit({ text: text.trim(), fileIds })
      if (taken && mode !== "answer") {
        for (const f of files) if (f.preview) URL.revokeObjectURL(f.preview)
        setFiles([])
      }
    } finally {
      setSending(false)
    }
  }

  const shownPlaceholder = limit
    ? backLine
    : mode === "working"
      ? COACH.placeholderWorking
      : mode === "answer"
        ? COACH.placeholderAnswer
        : placeholder

  return (
    <div className="w-full overflow-hidden rounded-18 border border-line bg-card shadow-composer">
      {notice}
      {/* On phones the dock is one row, + then the text then send, with files and chips above. */}
      <form
        className={cx(
          "flex flex-col gap-2 px-3.5 pt-3 pb-2.5",
          "max-sm:flex-row max-sm:flex-wrap max-sm:items-end max-sm:gap-x-1 max-sm:gap-y-0 max-sm:p-1.5",
          "max-sm:[&>ul]:basis-full max-sm:[&>ul]:px-1.5 max-sm:[&>ul]:pt-1 max-sm:[&>ul]:pb-2",
        )}
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        {files.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label={t`Files`}>
            {files.map((f) => (
              <li key={f.key}>
                <FileChipView
                  name={f.name}
                  mediaType={f.mediaType}
                  pages={f.chip?.pages ?? null}
                  progress={f.progress}
                  preview={f.preview}
                  onRemove={() => remove(f.key)}
                />
              </li>
            ))}
          </ul>
        )}
        {chips}
        <textarea
          ref={inputRef}
          rows={2}
          value={text}
          disabled={limit}
          autoFocus={autoFocus}
          enterKeyHint="send"
          aria-label={limit ? backLine : COACH.placeholder}
          placeholder={shownPlaceholder}
          onChange={(e) => onText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void submit()
            }
          }}
          className={cx(
            "field-sizing-content block max-h-60 min-h-12 w-full resize-none bg-transparent px-0.5 text-16 text-ink sm:text-15 outline-none placeholder:text-ink-muted disabled:cursor-not-allowed",
            // About six lines on a phone, then it scrolls.
            "max-sm:order-2 max-sm:max-h-[calc(6lh+1.25rem)] max-sm:min-h-11 max-sm:w-auto max-sm:min-w-0 max-sm:flex-1 max-sm:py-2.5",
          )}
        />
        <div className="flex items-center gap-2 max-sm:contents">
          {tools && (
            <div className="-ml-1 flex min-w-0 items-center gap-0.5 max-sm:order-5 max-sm:basis-full max-sm:px-1 max-sm:pb-1">
              {tools}
            </div>
          )}
          <span
            role="status"
            aria-live="polite"
            className="ml-auto text-13 text-ink-muted max-sm:order-4 max-sm:basis-full max-sm:px-2 max-sm:not-empty:pt-1"
          >
            {uploading > 0 && uploadingLine(uploading)}
          </span>
          {attachMenu ? (
            <AttachButton
              menu={attachMenu}
              disabled={limit || mode === "answer"}
              onUpload={() => picker.current?.click()}
              onLink={(link) => onText(text ? `${text.trimEnd()} ${link}` : link)}
            />
          ) : (
            <button
              type="button"
              aria-label={COACH.attach}
              disabled={limit || mode === "answer"}
              onClick={() => picker.current?.click()}
              className={cx(clipButton, phoneRound)}
            >
              <Paperclip aria-hidden size={16} strokeWidth={1.75} />
            </button>
          )}
          <input
            ref={picker}
            type="file"
            multiple
            accept={ACCEPT}
            hidden
            onChange={(e) => {
              attach(e.target.files)
              e.target.value = ""
            }}
          />
          {showStop ? (
            <button
              type="button"
              aria-label={COACH.stop}
              onClick={onStop}
              className={cx(
                "flex size-8 items-center justify-center rounded-full bg-action text-ink-on-dark transition-[background-color,transform] duration-150 ease-micro hover:bg-action-hover active:scale-[0.94] motion-reduce:active:scale-100",
                phoneRound,
                "max-sm:order-3",
              )}
            >
              <Square aria-hidden size={11} fill="currentColor" strokeWidth={0} />
            </button>
          ) : (
            <button
              type="submit"
              aria-label={COACH.send}
              disabled={!canSend}
              className={cx(
                "flex size-8 items-center justify-center rounded-full transition-[background-color,transform,box-shadow] duration-150 ease-micro active:scale-[0.94] motion-reduce:active:scale-100",
                phoneRound,
                "max-sm:order-3",
                "bg-linear-to-r from-accent-from via-accent-via to-accent-to text-action shadow-accent",
                "disabled:bg-none disabled:bg-chip disabled:text-ink-muted disabled:shadow-none",
              )}
            >
              <ArrowUp aria-hidden size={15} strokeWidth={2} />
            </button>
          )}
        </div>
      </form>
    </div>
  )
}

/** The dock's attach button: a quiet paperclip beside send. */
const clipButton =
  "flex size-8 items-center justify-center rounded-6 text-ink-meta transition-colors duration-150 ease-micro hover:bg-chip hover:text-ink data-popup-open:bg-chip disabled:pointer-events-none disabled:text-ink-muted/60 max-sm:order-1"

const plusButton =
  "flex size-[30px] items-center justify-center rounded-full border border-line-strong text-ink-secondary transition-colors duration-150 ease-micro hover:bg-chip hover:text-ink disabled:pointer-events-none disabled:text-ink-muted/60"

/** A phone's round dock button: 40 px drawn, 48 px to the thumb, on the text's last line. */
const phoneRound =
  "max-sm:relative max-sm:mb-0.5 max-sm:size-10 max-sm:shrink-0 max-sm:select-none max-sm:after:absolute max-sm:after:-inset-1 max-sm:after:content-['']"

const ICON = { size: 15, strokeWidth: 1.5, "aria-hidden": true } as const

/** W2.4: Upload a file, Add from Paper, Add a job from Apply, Paste a job link, then Recent. */
function AttachButton({
  menu,
  disabled,
  onUpload,
  onLink,
}: {
  menu: AttachMenu
  disabled: boolean
  onUpload: () => void
  onLink: (link: string) => void
}) {
  const paste = async () => {
    const text = await navigator.clipboard.readText().catch(() => "")
    const link = text.trim().match(/^https?:\/\/\S+$/u)?.[0]
    if (link) onLink(link)
    else toast(COACH.noLinkCopied)
  }
  const paperIcon = (kind: string) =>
    kind === "letter" ? <Mail {...ICON} /> : <FileText {...ICON} />
  const compact = useCompact()
  if (compact) {
    return (
      <AttachSheet
        menu={menu}
        disabled={disabled}
        onUpload={onUpload}
        onPaste={() => void paste()}
        paperIcon={paperIcon}
      />
    )
  }
  return (
    <Menu>
      <MenuTrigger aria-label={COACH.attach} disabled={disabled} className={clipButton}>
        <Paperclip aria-hidden size={16} strokeWidth={1.75} />
      </MenuTrigger>
      <MenuPopup side="top" align="end" className="w-64">
        <MenuItem icon={<Paperclip {...ICON} />} onClick={onUpload}>
          {COACH.uploadAFile}
        </MenuItem>
        <MenuSubmenu>
          <MenuSubmenuTrigger icon={<FileText {...ICON} />}>
            {COACH.addFromPaper}
          </MenuSubmenuTrigger>
          <MenuPopup className="max-h-80 w-64 overflow-y-auto">
            {menu.papers.map((paper) => (
              <MenuItem
                key={paper.id}
                icon={paperIcon(paper.kind)}
                onClick={() => menu.onPaper(paper)}
              >
                <span className="truncate">{paper.title}</span>
              </MenuItem>
            ))}
          </MenuPopup>
        </MenuSubmenu>
        <MenuSubmenu>
          <MenuSubmenuTrigger icon={<Briefcase {...ICON} />}>{COACH.addJob}</MenuSubmenuTrigger>
          <MenuPopup className="max-h-80 w-72 overflow-y-auto">
            {menu.jobs.map((job) => (
              <MenuItem key={job.number} onClick={() => menu.onJob(job)}>
                <span className="truncate">{job.label}</span>
              </MenuItem>
            ))}
          </MenuPopup>
        </MenuSubmenu>
        <MenuItem icon={<Link2 {...ICON} />} onClick={() => void paste()}>
          {COACH.pasteJobLink}
        </MenuItem>
        {menu.papers.length > 0 && (
          <>
            <MenuSeparator />
            <p className="px-2 pt-1 pb-0.5 text-12 text-ink-muted">{COACH.recent}</p>
            {menu.papers.slice(0, 2).map((paper) => (
              <MenuItem
                key={paper.id}
                icon={paperIcon(paper.kind)}
                shortcut={menu.chosen.includes(paper.id) ? "✓" : undefined}
                onClick={() => menu.onPaper(paper)}
              >
                <span className="truncate">{paper.title}</span>
              </MenuItem>
            ))}
          </>
        )}
      </MenuPopup>
    </Menu>
  )
}

const sheetRow =
  "flex min-h-11 w-full items-center gap-3 rounded-10 px-3 text-start text-15 text-ink select-none " +
  "transition-[background-color] duration-(--duration-micro) ease-micro active:bg-pressed"

/** W2.4 on a phone: the same choices as the menu, as a sheet with 44 px rows and no submenus. */
function AttachSheet({
  menu,
  disabled,
  onUpload,
  onPaste,
  paperIcon,
}: {
  menu: AttachMenu
  disabled: boolean
  onUpload: () => void
  onPaste: () => void
  paperIcon: (kind: string) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  // Each choice closes the sheet first, as a menu item closes its menu.
  const pick = (act: () => void) => () => {
    setOpen(false)
    act()
  }
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        aria-label={COACH.attach}
        disabled={disabled}
        className={cx(plusButton, phoneRound)}
      >
        <Plus aria-hidden size={16} strokeWidth={1.75} />
      </SheetTrigger>
      <SheetPopup title={COACH.addToChat}>
        <ul>
          <li>
            <button type="button" className={sheetRow} onClick={pick(onUpload)}>
              <Paperclip {...ICON} className="text-ink-secondary" />
              {COACH.uploadAFile}
            </button>
          </li>
          <li>
            <button type="button" className={sheetRow} onClick={pick(onPaste)}>
              <Link2 {...ICON} className="text-ink-secondary" />
              {COACH.pasteJobLink}
            </button>
          </li>
        </ul>
        {menu.papers.length > 0 && (
          <section aria-label={COACH.addFromPaper}>
            <h3 className="px-3 pt-4 pb-1 text-13 font-medium text-ink-muted">
              {COACH.addFromPaper}
            </h3>
            <ul>
              {menu.papers.map((paper) => {
                const chosen = menu.chosen.includes(paper.id)
                return (
                  <li key={paper.id}>
                    <button
                      type="button"
                      aria-pressed={chosen}
                      className={sheetRow}
                      onClick={pick(() => menu.onPaper(paper))}
                    >
                      <span className="text-ink-secondary">{paperIcon(paper.kind)}</span>
                      <span className="min-w-0 flex-1 truncate">{paper.title}</span>
                      {chosen && <Check {...ICON} className="shrink-0 text-ink" />}
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )}
        {menu.jobs.length > 0 && (
          <section aria-label={COACH.addJob}>
            <h3 className="px-3 pt-4 pb-1 text-13 font-medium text-ink-muted">{COACH.addJob}</h3>
            <ul>
              {menu.jobs.map((job) => (
                <li key={job.number}>
                  <button type="button" className={sheetRow} onClick={pick(() => menu.onJob(job))}>
                    <Briefcase {...ICON} className="shrink-0 text-ink-secondary" />
                    <span className="min-w-0 flex-1 truncate">{job.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </SheetPopup>
    </Sheet>
  )
}

/** The one-sentence wait line a composer shows after a send was refused for speed. */
export function useWaitNotice(): [ReactNode, (retryAfterMs: number) => void] {
  const [until, setUntil] = useState(0)
  useEffect(() => {
    if (!until) return
    const timer = setTimeout(() => setUntil(0), Math.max(0, until - Date.now()))
    return () => clearTimeout(timer)
  }, [until])
  const notice = until ? (
    <p role="status" className="px-3 pb-2 text-13 text-ink-2">
      {COACH.tooFast}
    </p>
  ) : null
  return [notice, (ms) => setUntil(Date.now() + Math.max(ms, 3_000))]
}
