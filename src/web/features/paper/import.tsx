import { t } from "@lingui/core/macro"
import { useNavigate } from "@tanstack/react-router"
import { CornerDownRight, FileUp } from "lucide-react"
import { type ReactNode, useRef, useState } from "react"
import type { UserId } from "../../../domain/ids.ts"
import type { PaperId } from "../../../domain/paper/ids.ts"
import type { Instant } from "../../../domain/time.ts"
import { CV_IDEAS, IMPORT, browserZone, limitStopLine } from "../../i18n/coach.ts"
import { usePersonCache, usePersonQuery } from "../../lib/person-query.ts"
import { personFetch } from "../../lib/session.ts"
import { useCommand } from "../../lib/use-command.ts"
import { Button } from "../../ui/button.tsx"
import { Dialog, DialogDescription, DialogPopup, DialogTitle } from "../../ui/dialog.tsx"
import { toast } from "../../ui/toast.tsx"
import { useMe } from "../coach/api.ts"
import { PAPERS } from "./library.tsx"
import { PaperSheet } from "./paper-card.tsx"

const ACCEPT =
  ".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"

type UnplacedLine = { readonly line: number; readonly text: string }
type Imported = { readonly paperId: string; readonly unplaced: readonly UnplacedLine[] }
type Step =
  | { readonly kind: "idle" }
  | { readonly kind: "reading"; readonly name: string }
  | { readonly kind: "review"; readonly imported: Imported }

const FAILURES: Record<string, (name: string) => string> = {
  too_large: IMPORT.tooLarge,
  unsupported: IMPORT.unsupported,
  unreadable: IMPORT.unreadable,
  no_text: IMPORT.unreadable,
  too_long: IMPORT.tooLong,
}

/**
 * Picks a PDF or Word file, imports it into a new Paper and shows the review screen. `onKept`
 * gets the new Paper when the person keeps it; by default it opens.
 */
export function useCvImport(onKept?: (paperId: string) => void): {
  pick: () => void
  busy: boolean
  element: ReactNode
} {
  const me = useMe()
  const input = useRef<HTMLInputElement>(null)
  const [step, setStep] = useState<Step>({ kind: "idle" })

  const upload = async (file: File) => {
    const importId = crypto.randomUUID()
    setStep({ kind: "reading", name: file.name })
    const form = new FormData()
    form.append("importId", importId)
    form.append("file", file)
    try {
      const res = await personFetch(me.id, "/api/paper/import", { method: "POST", body: form })
      const body = (await res.json().catch(() => ({}))) as Partial<Imported> & {
        code?: string
        resetsAt?: Instant
        reached?: boolean
      }
      if (res.ok && body.paperId) {
        setStep({
          kind: "review",
          imported: { paperId: body.paperId, unplaced: body.unplaced ?? [] },
        })
        return
      }
      if (body.code === "limit_reached" && body.resetsAt) {
        toast(limitStopLine(body.resetsAt, browserZone(), body.reached ?? false))
      } else {
        toast((FAILURES[body.code ?? ""] ?? (() => IMPORT.failed))(file.name))
      }
    } catch {
      toast(IMPORT.failed)
    }
    setStep({ kind: "idle" })
  }

  const element = (
    <>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        hidden
        aria-label={CV_IDEAS.importCv}
        onChange={(e) => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ""
          if (file) void upload(file)
        }}
      />
      {step.kind === "reading" && <ReadingDialog name={step.name} />}
      {step.kind === "review" && (
        <ImportReview
          imported={step.imported}
          onKept={onKept}
          onClose={() => setStep({ kind: "idle" })}
        />
      )}
    </>
  )
  return { pick: () => input.current?.click(), busy: step.kind !== "idle", element }
}

/**
 * W4.2's ideas for a new CV. "Turn my old CV into a Paper" imports a file into a new Paper and
 * opens the review screen; the other ideas are sent as messages.
 */
export function CvIdeas({
  onSend,
  disabled,
}: {
  onSend: (text: string) => void
  disabled: boolean
}) {
  const cvImport = useCvImport()
  return (
    <section aria-labelledby="cv-ideas" className="flex flex-col gap-3 px-1 pb-3">
      <div>
        <h2 id="cv-ideas" className="text-15 font-semibold text-ink">
          {CV_IDEAS.title}
        </h2>
        <p className="text-13 text-ink-muted">{CV_IDEAS.hint}</p>
      </div>
      <ul className="flex flex-col gap-2" aria-label={t`Ideas`}>
        <li>
          <IdeaButton
            icon={<FileUp aria-hidden size={14} strokeWidth={1.5} />}
            label={CV_IDEAS.importCv}
            disabled={cvImport.busy}
            onClick={cvImport.pick}
          />
        </li>
        {CV_IDEAS.prompts.map((prompt) => (
          <li key={prompt}>
            <IdeaButton
              icon={<CornerDownRight aria-hidden size={14} strokeWidth={1.5} />}
              label={prompt}
              disabled={disabled}
              onClick={() => onSend(prompt)}
            />
          </li>
        ))}
      </ul>
      {cvImport.element}
    </section>
  )
}

function IdeaButton({
  icon,
  label,
  disabled,
  onClick,
}: {
  icon: ReactNode
  label: string
  disabled: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex h-9 w-full items-center gap-2.5 rounded-10 border border-line bg-card px-3 text-left text-14 text-ink transition-colors duration-150 ease-micro hover:bg-chip disabled:opacity-50"
    >
      <span className="text-ink-muted">{icon}</span>
      <span className="truncate">{label}</span>
    </button>
  )
}

function ReadingDialog({ name }: { name: string }) {
  return (
    <Dialog open disablePointerDismissal>
      <DialogPopup>
        <DialogTitle>{IMPORT.reading(name)}</DialogTitle>
        <DialogDescription>{IMPORT.readingHint}</DialogDescription>
      </DialogPopup>
    </Dialog>
  )
}

type PaperView = { readonly page: string; readonly title: string }

/** The review screen: the new Paper beside the lines that found no place, then Keep or Discard. */
export function ImportReview({
  imported,
  onKept,
  onClose,
}: {
  imported: Imported
  onKept?: (paperId: string) => void
  onClose: () => void
}) {
  const me = useMe()
  const userId = me.id as UserId
  const navigate = useNavigate()
  const cache = usePersonCache(me.id)
  const remove = useCommand("paper.delete", { userId })
  const [busy, setBusy] = useState(false)
  const paper = usePersonQuery(me.id, ["paper", imported.paperId, "review"], async (request) => {
    const res = await request(`/api/paper/${encodeURIComponent(imported.paperId)}`)
    if (!res.ok) throw new Error(`paper ${res.status}`)
    return (await res.json()) as PaperView
  })
  const { unplaced } = imported

  const keep = async () => {
    await cache.invalidate(PAPERS)
    onClose()
    if (onKept) onKept(imported.paperId)
    else void navigate({ to: "/cvs/$id", params: { id: imported.paperId } })
  }
  const discard = async () => {
    setBusy(true)
    try {
      await remove.send({ paperId: imported.paperId as PaperId })
      await cache.invalidate(PAPERS)
      toast(IMPORT.discarded)
      onClose()
    } catch {
      toast(IMPORT.failed)
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) void cache.invalidate(PAPERS).then(onClose)
      }}
    >
      <DialogPopup className="flex max-h-[calc(100vh-48px)] w-[880px] flex-col gap-5">
        <div>
          <DialogTitle>{IMPORT.reviewTitle}</DialogTitle>
          <DialogDescription className="text-14 text-ink-muted">
            {paper.data?.title ?? " "}
          </DialogDescription>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-5 sm:flex-row">
          <div
            role="img"
            aria-label={paper.data?.title ?? IMPORT.reviewTitle}
            className="h-[420px] w-[397px] max-w-full shrink-0 overflow-y-auto overflow-x-hidden rounded-6 border border-line bg-card"
          >
            {paper.data && (
              <PaperSheet
                html={paper.data.page}
                className="pointer-events-none w-[794px] origin-top-left scale-50 select-none"
              />
            )}
          </div>
          <section
            aria-labelledby="unplaced"
            className="flex min-h-0 min-w-0 flex-1 flex-col gap-2"
          >
            <h3 id="unplaced" className="text-15 font-semibold">
              {unplaced.length === 0 ? IMPORT.allPlaced : IMPORT.unplaced(unplaced.length)}
            </h3>
            {unplaced.length > 0 && (
              <>
                <p className="text-13 text-ink-muted">{IMPORT.unplacedHint}</p>
                <ol
                  aria-label={t`Unplaced lines`}
                  className="flex flex-col gap-1.5 overflow-y-auto"
                >
                  {unplaced.map((u) => (
                    <li
                      key={u.line}
                      className="flex gap-3 rounded-8 bg-field px-3 py-2 text-14 text-ink"
                    >
                      <span className="w-14 shrink-0 text-13 text-ink-muted tabular-nums">
                        {IMPORT.lineNumber(u.line)}
                      </span>
                      <span className="min-w-0 break-words select-text">{u.text}</span>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </section>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={() => void discard()}>
            {IMPORT.discard}
          </Button>
          <Button variant="dark" disabled={busy} onClick={() => void keep()}>
            {IMPORT.keep}
          </Button>
        </div>
      </DialogPopup>
    </Dialog>
  )
}
