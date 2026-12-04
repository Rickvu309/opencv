import { FileText, Image, X } from "lucide-react"
import { COACH, fileLine } from "../../i18n/coach.ts"
import { cx } from "../../ui/cx.ts"

export type FileChipProps = {
  name: string
  mediaType: string
  pages: number | null
  /** 0 to 1 while uploading, null once uploaded. */
  progress: number | null
  /** An object URL for an image, shown as its thumb. */
  preview?: string | null
  onRemove?: () => void
  className?: string
}

/** W2.10: an attached file, with its upload bar until the server has it. */
export function FileChipView({
  name,
  mediaType,
  pages,
  progress,
  preview,
  onRemove,
  className,
}: FileChipProps) {
  const image = mediaType.startsWith("image/")
  return (
    <div
      className={cx(
        "flex h-[52px] w-60 min-w-0 items-center gap-2.5 rounded-10 border border-line bg-chip py-2 pr-2 pl-2",
        className,
      )}
    >
      <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-8 border border-line bg-card text-ink-secondary">
        {image && preview && progress === null ? (
          <img src={preview} alt="" className="size-full object-cover" />
        ) : image ? (
          <Image aria-hidden size={14} strokeWidth={1.5} />
        ) : (
          <FileText aria-hidden size={14} strokeWidth={1.5} />
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="truncate text-13 font-medium text-ink">{name}</span>
        {progress === null ? (
          <span className="truncate text-12 text-ink-muted">{fileLine(mediaType, pages)}</span>
        ) : (
          <span
            role="progressbar"
            aria-label={name}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
            className="block h-[3px] overflow-hidden rounded-full bg-line"
          >
            <span
              className="block h-full origin-left rounded-full bg-action transition-transform duration-150 ease-micro motion-reduce:transition-none"
              style={{ transform: `scaleX(${progress})` }}
            />
          </span>
        )}
      </span>
      {onRemove && (
        <button
          type="button"
          aria-label={COACH.removeFile(name)}
          onClick={onRemove}
          className="flex size-6 shrink-0 items-center justify-center rounded-6 text-ink-muted transition-colors duration-150 ease-micro hover:bg-selected hover:text-ink"
        >
          <X aria-hidden size={12} strokeWidth={1.75} />
        </button>
      )}
    </div>
  )
}
