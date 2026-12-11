import { t } from "@lingui/core/macro"
import { Link } from "@tanstack/react-router"
import { Share } from "lucide-react"
import { useRef, useState } from "react"
import type { UserId } from "../../../domain/ids.ts"
import { COACH } from "../../i18n/coach.ts"
import { usePersonQuery } from "../../lib/person-query.ts"
import { SidebarToggle } from "../../shell/main-panel.tsx"
import { toast } from "../../ui/toast.tsx"
import { downloadPaper, sharePaper } from "../paper/download.ts"
import { CvIdeas } from "../paper/import.tsx"
import { DockedPaper, type EditablePaper } from "../paper/editor/editor.tsx"
import { useChat, useMe } from "./api.ts"
import { ChatThread } from "./chat.tsx"
import { WritingButton, useWritingSettings } from "./cv-tools.tsx"

/** The newest Paper a chat's runs wrote, for a chat started before it kept its CV. */
function lastWritten(items: ReturnType<typeof useChat>["data"]): string | null {
  for (const item of [...(items?.items ?? [])].reverse()) {
    const artifact = item.run?.view.artifacts.at(-1)
    if (artifact) return artifact.paperId
  }
  return null
}

/**
 * The Dec 2026 workspace: one chat, and the CV it writes open beside it. With no CV, or with
 * the CV closed, the chat takes the page.
 */
export function Workspace({
  chatId,
  paperId: given,
  fresh = false,
}: {
  chatId: string
  paperId?: string
  /** The chat has no message yet. */
  fresh?: boolean
}) {
  const me = useMe()
  const chat = useChat(chatId, !fresh)
  const paperId = given ?? chat.data?.chat.paperId ?? lastWritten(chat.data) ?? null
  const [closed, setClosed] = useState(false)
  const [writingBlock, setWritingBlock] = useState<string | null>(null)
  const [selection, setSelection] = useState<string | null>(null)
  const [writing, setWriting] = useWritingSettings()
  const input = useRef<HTMLTextAreaElement>(null)

  const paper = usePersonQuery(
    me.id,
    ["paper", paperId ?? "none"],
    async (request): Promise<EditablePaper | null> => {
      const res = await request(`/api/paper/${encodeURIComponent(paperId ?? "")}`)
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`/api/paper ${res.status}`)
      return (await res.json()) as EditablePaper
    },
    // The editor owns the text once open; a refetch would only rebuild it.
    { enabled: paperId !== null, staleTime: Number.POSITIVE_INFINITY },
  )
  const doc = paper.data ?? null
  const open = doc !== null && !closed

  const share = async () => {
    if (!doc) return
    const shared = await sharePaper(me.id, doc.id, doc.title).catch(() => false)
    if (!shared) {
      await downloadPaper(me.id, doc.id, doc.title, "pdf")
      toast(t`Saved the PDF. Attach it wherever you want to share it.`)
    }
  }

  const title = doc?.title ?? chat.data?.chat.title ?? COACH.newChat
  const chatPaper = doc ? { id: doc.id, title: doc.title, kind: doc.kind } : undefined
  const ask = (text: string) => {
    setSelection(text)
    requestAnimationFrame(() => input.current?.focus())
  }

  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-card">
      <title>{title}</title>
      <header className="flex h-14 shrink-0 items-center gap-2.5 border-b border-rule px-4">
        <SidebarToggle />
        <nav aria-label={t`Breadcrumb`} className="flex min-w-0 items-center gap-2.5 text-14">
          {doc ? (
            <>
              <Link to="/cvs" className="shrink-0 text-ink-muted hover:text-ink">
                {t`My CVs`}
              </Link>
              <span aria-hidden className="text-line-strong">
                /
              </span>
              <span aria-current="page" className="truncate font-medium text-ink">
                {doc.title}
              </span>
            </>
          ) : (
            <span aria-current="page" className="truncate font-medium text-ink">
              {title}
            </span>
          )}
        </nav>
        <span className="flex-1" />
        {doc && closed && (
          <button
            type="button"
            onClick={() => setClosed(false)}
            className="inline-flex h-8 items-center rounded-8 border border-line px-3 text-13 font-medium text-ink transition-colors duration-150 ease-micro hover:bg-chip"
          >
            {t`Show CV`}
          </button>
        )}
        {doc && (
          <button
            type="button"
            onClick={() => void share()}
            className="inline-flex h-8 items-center gap-1.5 rounded-8 border border-line bg-card px-3 text-13 font-medium text-ink transition-colors duration-150 ease-micro hover:bg-chip"
          >
            <Share aria-hidden size={15} strokeWidth={1.75} />
            {t`Share`}
          </button>
        )}
      </header>
      <div className="flex min-h-0 flex-1">
        <div
          className={
            open
              ? "flex w-[400px] shrink-0 flex-col border-r border-rule"
              : "flex min-w-0 flex-1 flex-col"
          }
        >
          {(fresh || !chat.isPending) && (
            <ChatThread
              key={chatId}
              chatId={chatId}
              fresh={fresh}
              layout={open ? "panel" : "page"}
              paper={chatPaper}
              selection={selection}
              onSelectionUsed={() => setSelection(null)}
              inputRef={input}
              onWriting={setWritingBlock}
              writing={doc && writing.on ? { length: writing.length } : null}
              showPaperCard
              empty={doc?.kind === "cv" ? CvIdeas : undefined}
              placeholder={doc ? t`Ask for a change` : undefined}
              tools={doc ? <WritingButton settings={writing} onChange={setWriting} /> : undefined}
            />
          )}
        </div>
        {open && (
          <DockedPaper
            key={doc.id}
            paper={doc}
            userId={me.id as UserId}
            writing={writingBlock}
            onAsk={ask}
            onClose={() => setClosed(true)}
          />
        )}
      </div>
    </main>
  )
}
