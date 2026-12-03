import { Link } from "@tanstack/react-router"
import { FileText, Undo2 } from "lucide-react"
import type { RunEvent } from "../../../domain/coach/events.ts"
import { COACH, changesLine } from "../../i18n/coach.ts"
import { Tooltip } from "../../ui/tooltip.tsx"

type Artifact = Extract<RunEvent, { t: "artifact" }>

/** W2.8: the Paper a Run changed. */
export function ArtifactCard({ artifact }: { artifact: Artifact }) {
  return (
    <div className="flex items-center gap-3.5 rounded-14 border border-line bg-card py-3 pr-3 pl-3.5 shadow-card">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-8 border border-line bg-field text-ink-secondary">
        <FileText aria-hidden size={15} strokeWidth={1.5} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-15 font-medium text-ink">{artifact.title}</span>
        <span className="truncate text-13 text-ink-muted">
          {changesLine(artifact.changes, artifact.fits)}
        </span>
      </span>
      <Link
        to="/paper/$id"
        params={{ id: artifact.paperId }}
        aria-label={`${COACH.open} ${artifact.title}`}
        className="inline-flex h-8 shrink-0 items-center rounded-full bg-action px-4 text-14 font-medium text-ink-on-dark transition-[background-color,transform] duration-150 ease-micro hover:bg-action-hover active:scale-[0.97] motion-reduce:active:scale-100"
      >
        {COACH.open}
      </Link>
    </div>
  )
}

/** Keep and Undo arrive with OC-14; until then the button shows and says so. */
export function UndoChanges() {
  return (
    <Tooltip label={COACH.undoSoon} side="top">
      <button
        type="button"
        aria-disabled="true"
        onClick={(e) => e.preventDefault()}
        className="inline-flex h-7 cursor-not-allowed items-center gap-1.5 rounded-6 px-2 text-13 text-ink-muted"
      >
        <Undo2 aria-hidden size={14} strokeWidth={1.5} />
        {COACH.undoChanges}
      </button>
    </Tooltip>
  )
}
