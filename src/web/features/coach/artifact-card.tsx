import { Link } from "@tanstack/react-router"
import { FileText, Undo2 } from "lucide-react"
import type { RunEvent } from "../../../domain/coach/events.ts"
import { useState } from "react"
import { COACH, changesLine, undoneLine } from "../../i18n/coach.ts"
import { toast } from "../../ui/toast.tsx"
import { undoRun } from "./api.ts"

type Artifact = Extract<RunEvent, { t: "artifact" }>

/** W2.8: the Paper a Run changed. */
export function ArtifactCard({ artifact }: { artifact: Artifact }) {
  return (
    <div className="flex items-center gap-3.5 rounded-14 border border-line bg-card py-3 pr-3 pl-3.5 shadow-card">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-8 border border-line bg-field text-ink-secondary">
        <FileText aria-hidden size={15} strokeWidth={1.5} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-15 font-medium text-ink max-sm:whitespace-normal max-sm:wrap-break-word">
          {artifact.title}
        </span>
        <span className="truncate text-13 text-ink-muted">
          {changesLine(artifact.changes, artifact.fits)}
        </span>
      </span>
      <Link
        to="/paper/$id"
        params={{ id: artifact.paperId }}
        aria-label={`${COACH.open} ${artifact.title}`}
        className="inline-flex h-8 shrink-0 items-center rounded-full bg-action px-4 max-sm:h-10 text-14 font-medium text-ink-on-dark transition-[background-color,transform] duration-150 ease-micro hover:bg-action-hover active:scale-[0.97] motion-reduce:active:scale-100"
      >
        {COACH.open}
      </Link>
    </div>
  )
}

/** Reverts every change and job move of one run, the Apply half through receipt undo (W2.8). */
export function UndoChanges({
  runId,
  undone = false,
  onUndone,
}: {
  runId: string
  /** Everything the run wrote is already reverted. */
  undone?: boolean
  onUndone?: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(undone)
  const undo = async () => {
    setBusy(true)
    const res = await undoRun(runId).catch(() => null)
    setBusy(false)
    if (!res) {
      toast(COACH.undoFailed)
      return
    }
    setDone(true)
    onUndone?.()
    toast(undoneLine(res.undone, res.alreadyResolved))
  }
  return (
    <button
      type="button"
      disabled={busy || done}
      onClick={() => void undo()}
      className="inline-flex h-7 items-center gap-1.5 rounded-6 px-2 text-13 text-ink-muted transition-colors duration-150 ease-micro hover:bg-chip hover:text-ink disabled:pointer-events-none"
    >
      <Undo2 aria-hidden size={14} strokeWidth={1.5} />
      {done ? COACH.changesUndone : COACH.undoChanges}
    </button>
  )
}
