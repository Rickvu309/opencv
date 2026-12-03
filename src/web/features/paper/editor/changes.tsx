import { t } from "@lingui/core/macro"
import type { Editor } from "@tiptap/core"
import { Check, Undo2 } from "lucide-react"
import { useEffect, useState, useSyncExternalStore } from "react"
import { type PendingChange, pendingChanges } from "../../../../domain/paper/ops.ts"
import { COACH, pendingLine } from "../../../i18n/coach.ts"
import { toast } from "../../../ui/toast.tsx"
import { resolveChanges } from "../../coach/api.ts"

const CHANGE = "ins[data-change-id], del[data-change-id], [data-suggest][data-change-id]"

/** The Coach's pending changes in the document, kept current as steps arrive. */
export function usePendingChanges(editor: Editor | null): readonly PendingChange[] {
  const [store] = useState(() => {
    let cached: { doc: unknown; changes: readonly PendingChange[] } = { doc: null, changes: [] }
    return {
      subscribe: (fn: () => void) => {
        editor?.on("transaction", fn)
        return () => {
          editor?.off("transaction", fn)
        }
      },
      read: (): readonly PendingChange[] => {
        const doc = editor?.state.doc
        if (!doc) return cached.changes
        if (cached.doc !== doc) cached = { doc, changes: pendingChanges(doc) }
        return cached.changes
      },
    }
  })
  return useSyncExternalStore(store.subscribe, store.read)
}

async function resolve(paperId: string, mode: "keep" | "undo", changeIds?: readonly string[]) {
  const ok = await resolveChanges(paperId, changeIds ? { mode, changeIds } : { mode }).catch(
    () => false,
  )
  if (!ok) toast(COACH.undoFailed)
}

type Open = { readonly changeId: string; readonly top: number; readonly left: number }

/**
 * Keep and Undo for one change, from a click on its marked words or its block. The server
 * writes the result as steps, which reach this tab like any other remote step.
 */
export function ChangePopover({ editor, paperId }: { editor: Editor; paperId: string }) {
  const [open, setOpen] = useState<Open | null>(null)
  const changes = usePendingChanges(editor)

  useEffect(() => {
    const root = editor.view.dom
    const onClick = (e: MouseEvent) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>(CHANGE)
      if (!el || !root.contains(el)) {
        setOpen(null)
        return
      }
      const rect = el.getBoundingClientRect()
      setOpen({ changeId: el.dataset.changeId ?? "", top: rect.bottom + 6, left: rect.left })
    }
    root.addEventListener("click", onClick)
    return () => root.removeEventListener("click", onClick)
  }, [editor])

  const shown = open && changes.some((c) => c.changeId === open.changeId) ? open : null
  if (!shown) return null
  const act = (mode: "keep" | "undo") => {
    setOpen(null)
    void resolve(paperId, mode, [shown.changeId])
  }
  return (
    <div
      role="dialog"
      aria-label={t`Coach change`}
      style={{ top: shown.top, left: shown.left }}
      className="fixed z-40 flex items-center gap-1 rounded-10 border border-line bg-card p-1 shadow-menu"
    >
      <button type="button" onClick={() => act("keep")} className={action}>
        <Check aria-hidden size={14} strokeWidth={1.75} />
        {COACH.keep}
      </button>
      <button type="button" onClick={() => act("undo")} className={action}>
        <Undo2 aria-hidden size={14} strokeWidth={1.5} />
        {COACH.undo}
      </button>
    </div>
  )
}

const action =
  "inline-flex h-7 items-center gap-1.5 rounded-6 px-2 text-13 text-ink-secondary transition-colors duration-150 ease-micro hover:bg-chip hover:text-ink"

/** "2 changes to keep or undo", with Keep all and Undo for every pending change on the Paper. */
export function PendingChanges({ editor, paperId }: { editor: Editor; paperId: string }) {
  const changes = usePendingChanges(editor)
  if (changes.length === 0) return null
  return (
    <div className="flex items-center gap-0.5 border-line border-b px-3 py-1.5 text-13 whitespace-nowrap text-ink-secondary">
      <span className="mr-auto truncate pl-1">{pendingLine(changes.length)}</span>
      <button type="button" onClick={() => void resolve(paperId, "keep")} className={action}>
        <Check aria-hidden size={14} strokeWidth={1.75} />
        {COACH.keepAll}
      </button>
      <button type="button" onClick={() => void resolve(paperId, "undo")} className={action}>
        <Undo2 aria-hidden size={14} strokeWidth={1.5} />
        {COACH.undoChanges}
      </button>
    </div>
  )
}
