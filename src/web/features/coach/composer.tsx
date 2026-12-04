import { ArrowUp, Plus, Square } from "lucide-react"
import { type ReactNode, type Ref, useEffect, useRef, useState } from "react"
import { COACH, uploadingLine } from "../../i18n/coach.ts"
import { cx } from "../../ui/cx.ts"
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
  backLine = "Coach is back Monday",
  notice,
  inputRef,
  autoFocus,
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
      <form
        className="flex flex-col gap-2 px-3.5 pt-3 pb-2.5"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        {files.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label="Files">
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
        <textarea
          ref={inputRef}
          rows={2}
          value={text}
          disabled={limit}
          autoFocus={autoFocus}
          aria-label={limit ? backLine : COACH.placeholder}
          placeholder={shownPlaceholder}
          onChange={(e) => onText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void submit()
            }
          }}
          className="field-sizing-content block max-h-60 min-h-12 w-full resize-none bg-transparent px-0.5 text-15 text-ink outline-none placeholder:text-ink-muted disabled:cursor-not-allowed"
        />
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label={COACH.attach}
            disabled={limit || mode === "answer"}
            onClick={() => picker.current?.click()}
            className="flex size-[30px] items-center justify-center rounded-full border border-line-strong text-ink-secondary transition-colors duration-150 ease-micro hover:bg-chip hover:text-ink disabled:pointer-events-none disabled:text-ink-muted/60"
          >
            <Plus aria-hidden size={14} strokeWidth={1.75} />
          </button>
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
          <span role="status" aria-live="polite" className="ml-auto text-13 text-ink-muted">
            {uploading > 0 && uploadingLine(uploading)}
          </span>
          {showStop ? (
            <button
              type="button"
              aria-label={COACH.stop}
              onClick={onStop}
              className="flex size-8 items-center justify-center rounded-full bg-action text-ink-on-dark transition-[background-color,transform] duration-150 ease-micro hover:bg-action-hover active:scale-[0.94] motion-reduce:active:scale-100"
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
