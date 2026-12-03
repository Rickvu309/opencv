import { t } from "@lingui/core/macro"
import { X } from "lucide-react"
import { useState } from "react"
import type { UserId } from "../../../domain/ids.ts"
import { COACH } from "../../i18n/coach.ts"
import { usePersonQuery } from "../../lib/person-query.ts"
import { usePapers } from "../paper/library.tsx"
import { type MessageContext, useMe } from "./api.ts"
import type { AttachJob, AttachMenu, AttachPaper } from "./composer.tsx"

type Attached =
  | { readonly kind: "paper"; readonly paper: AttachPaper }
  | { readonly kind: "job"; readonly job: AttachJob }

export type ContextChip = {
  readonly key: string
  readonly label: string
  readonly remove: () => void
}

/** W2.4: the Paper and jobs added with the composer's "+", and the context the next message carries. */
export function useAttachments() {
  const me = useMe()
  const papers = usePapers(me.id as UserId)
  const jobs = useJobs()
  const [attached, setAttached] = useState<readonly Attached[]>([])
  const drop = (gone: Attached) => setAttached((all) => all.filter((a) => a !== gone))

  const menu: AttachMenu = {
    papers: papers.data ?? [],
    jobs: jobs.data ?? [],
    chosen: attached.flatMap((a) => (a.kind === "paper" ? [a.paper.id] : [])),
    onPaper: (paper) =>
      setAttached((all) => [...all.filter((a) => a.kind !== "paper"), { kind: "paper", paper }]),
    onJob: (job) =>
      setAttached((all) =>
        all.some((a) => a.kind === "job" && a.job.number === job.number)
          ? all
          : [...all, { kind: "job", job }],
      ),
  }

  const chips: ContextChip[] = attached.map((a) =>
    a.kind === "paper"
      ? { key: a.paper.id, label: a.paper.title, remove: () => drop(a) }
      : { key: `job-${a.job.number}`, label: a.job.label, remove: () => drop(a) },
  )

  /** An added Paper wins over the one open in the editor. */
  const context = (
    open: { paperId?: string; selection?: string | null } = {},
  ): MessageContext | undefined => {
    const added = attached.find((a) => a.kind === "paper")
    const paperId = added?.kind === "paper" ? added.paper.id : open.paperId
    const jobNumbers = attached.flatMap((a) => (a.kind === "job" ? [a.job.number] : []))
    const { selection } = open
    if (!paperId && !selection && jobNumbers.length === 0) return undefined
    return {
      ...(paperId ? { paperId } : {}),
      ...(selection ? { selection } : {}),
      ...(jobNumbers.length > 0 ? { jobNumbers } : {}),
    }
  }

  return { menu, chips, context, clear: () => setAttached([]) }
}

/** The context a message carries, as removable chips above the composer's text. */
export function ContextChips({ chips }: { chips: readonly ContextChip[] }) {
  if (chips.length === 0) return null
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label={t`Context`}>
      {chips.map((chip) => (
        <li key={chip.key}>
          <span className="inline-flex h-7 max-w-64 items-center gap-1 rounded-full border border-line bg-field pr-1 pl-2.5 text-13 text-ink-secondary">
            <span className="truncate">{chip.label}</span>
            <button
              type="button"
              aria-label={COACH.removeContext(chip.label)}
              onClick={chip.remove}
              className="flex size-5 items-center justify-center rounded-full text-ink-muted hover:bg-chip hover:text-ink"
            >
              <X aria-hidden size={12} strokeWidth={1.75} />
            </button>
          </span>
        </li>
      ))}
    </ul>
  )
}

type BoardJobs = { cards: { number: number; company: string; role: string | null }[] }

/** The person's jobs for "Add a job from Apply", by board number. */
function useJobs() {
  const me = useMe()
  return usePersonQuery(
    me.id,
    ["coach", "jobs"],
    async (request): Promise<AttachJob[]> => {
      const res = await request("/api/reads/board.read", { method: "POST", body: "{}" })
      if (!res.ok) return []
      const board = (await res.json()) as BoardJobs
      return board.cards.map((c) => ({
        number: c.number,
        label: `${c.number}  ${c.role ? `${c.role}, ` : ""}${c.company}`,
      }))
    },
    { staleTime: 30_000 },
  )
}
