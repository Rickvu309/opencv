import { t } from "@lingui/core/macro"
import { ChevronDown, ChevronRight, CircleAlert, Copy, Lightbulb } from "lucide-react"
import { type ReactNode, useEffect, useId, useState } from "react"
import type { ProposalStatus, RunView } from "../../../domain/coach/events.ts"
import type { Instant } from "../../../domain/time.ts"
import { COACH, workedFor, workingFor } from "../../i18n/coach.ts"
import { IconButton } from "../../ui/button.tsx"
import { toast } from "../../ui/toast.tsx"
import type { ChatMessage } from "./api.ts"
import { ArtifactCard, UndoChanges } from "./artifact-card.tsx"
import { FileChipView } from "./file-chip.tsx"
import { ProposalCard } from "./proposal-card.tsx"
import { StepList } from "./step-list.tsx"

/** What the person sent, right aligned. */
export function PersonMessage({ message }: { message: Pick<ChatMessage, "text" | "files"> }) {
  return (
    <div className="flex flex-col items-end gap-2">
      {message.files.length > 0 && (
        <ul className="flex flex-wrap justify-end gap-2" aria-label={t`Files`}>
          {message.files.map((f) => (
            <li key={f.id}>
              <FileChipView name={f.name} mediaType={f.mediaType} pages={f.pages} progress={null} />
            </li>
          ))}
        </ul>
      )}
      {message.text && (
        <p className="max-w-[80%] rounded-22 bg-pressed px-4 py-2.5 text-15 whitespace-pre-wrap wrap-anywhere text-ink max-sm:max-w-[85%]">
          {message.text}
        </p>
      )}
    </div>
  )
}

function useSecondsSince(start: Instant, running: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [running])
  return Math.max(0, now - Date.parse(start))
}

/** "Working, 9s" while the Run works, "Worked for 38s" after; either one opens the Run steps. */
function ActivityLine({
  view,
  startedAt,
  expanded,
  onToggle,
  stepsId,
}: {
  view: RunView
  startedAt: Instant
  expanded: boolean
  onToggle: () => void
  stepsId: string
}) {
  const working = view.end.kind === "working"
  // A Run waiting on a Question isn't working, and its worked time only arrives with `done`.
  const ticking = working && !view.question
  const elapsed = useSecondsSince(startedAt, ticking)
  const label =
    view.end.kind === "done" ? workedFor(view.end.workedMs) : ticking ? workingFor(elapsed) : null
  if (!label) return null
  const content = (
    <>
      <Lightbulb aria-hidden size={14} strokeWidth={1.5} />
      <span className="tabular-nums">{label}</span>
    </>
  )
  if (view.steps.length === 0) {
    return <p className="flex h-7 items-center gap-2 text-13 text-ink-muted">{content}</p>
  }
  const Chevron = expanded ? ChevronDown : ChevronRight
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-controls={stepsId}
      onClick={onToggle}
      className="-mx-1.5 flex h-7 items-center gap-2 self-start rounded-6 px-1.5 text-13 text-ink-muted transition-colors duration-150 ease-micro hover:bg-chip hover:text-ink-secondary"
    >
      {content}
      <Chevron aria-hidden size={13} strokeWidth={1.5} />
    </button>
  )
}

function Skeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-2.5 pt-2">
      <span className="h-2 w-full rounded-full bg-line" />
      <span className="h-2 w-[91%] rounded-full bg-line" />
      <span className="h-2 w-[62%] rounded-full bg-line" />
    </div>
  )
}

/** Coach's side of one Run: activity line, Run steps, reply text, changed Paper, Proposals. */
export function RunReply({
  view,
  runId,
  decisions = {},
  changed = false,
  undone = false,
  paperId,
  startedAt,
  limitLine,
  children,
}: {
  view: RunView
  runId?: string
  /** Each Proposal's decision as last read. */
  decisions?: Readonly<Record<string, ProposalStatus>>
  /** The Run wrote something, so "Undo changes" shows even with no Paper card. */
  changed?: boolean
  /** "Undo changes" already reverted everything the Run wrote. */
  undone?: boolean
  /** The Paper open beside the chat: its own card would only point back at it. */
  paperId?: string
  startedAt: Instant
  /** Why a Run that stopped at the Weekly limit stopped, and when the limit resets. */
  limitLine?: string
  children?: ReactNode
}) {
  const working = view.end.kind === "working"
  const [open, setOpen] = useState<boolean | null>(null)
  const expanded = open ?? working
  const stepsId = useId()
  const waiting = working && !view.text && !view.question
  const [approved, setApproved] = useState(false)
  const [undoneHere, setUndoneHere] = useState(false)
  const undoable = view.artifacts.length > 0 || changed || approved

  const copy = async () => {
    await navigator.clipboard.writeText(view.text)
    toast(COACH.copied)
  }

  return (
    <div className="flex flex-col gap-3">
      <div aria-live="polite" className="flex flex-col gap-3">
        <ActivityLine
          view={view}
          startedAt={startedAt}
          expanded={expanded}
          onToggle={() => setOpen(!expanded)}
          stepsId={stepsId}
        />
        {expanded && view.steps.length > 0 && <StepList id={stepsId} steps={view.steps} />}
        {waiting && <Skeleton />}
        {view.text && (
          <p className="text-15 leading-[1.6] whitespace-pre-wrap wrap-break-word text-ink">
            {view.text}
          </p>
        )}
        {view.end.kind === "done" && view.end.reason === "stopped" && (
          <p className="text-13 text-ink-muted">{COACH.stopped}</p>
        )}
        {view.end.kind === "done" && view.end.reason === "limit" && limitLine && (
          <p className="text-13 text-ink-muted">{limitLine}</p>
        )}
        {view.end.kind === "error" && (
          <p className="flex items-center gap-2 text-14 text-error">
            <CircleAlert aria-hidden size={14} strokeWidth={1.5} />
            {view.end.message}
          </p>
        )}
      </div>
      {view.artifacts
        .filter((a) => a.paperId !== paperId)
        .map((a) => (
          <ArtifactCard key={`${a.paperId}-${a.title}`} artifact={a} />
        ))}
      {view.proposals.map((p) => (
        <ProposalCard
          key={p.proposalId}
          proposal={p}
          status={decisions[p.proposalId] ?? "open"}
          closed={undoneHere || undone}
          onDecided={(status) => status === "approved" && setApproved(true)}
        />
      ))}
      {!working && (view.text || undoable) && (
        <div className="-ml-1.5 flex items-center gap-1">
          {view.text && (
            <IconButton
              label={COACH.copy}
              icon={<Copy size={14} strokeWidth={1.5} />}
              onClick={() => void copy()}
            />
          )}
          {undoable && runId && (
            <UndoChanges runId={runId} undone={undone} onUndone={() => setUndoneHere(true)} />
          )}
        </div>
      )}
      {children}
    </div>
  )
}
