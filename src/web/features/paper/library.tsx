import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import type { UserId } from "../../../domain/ids.ts"
import type { PaperId } from "../../../domain/paper/ids.ts"
import { type DataKey, usePersonCache, usePersonQuery } from "../../lib/person-query.ts"
import { useCommand } from "../../lib/use-command.ts"
import { FAVORITES } from "../../shell/favorites.tsx"
import { MainPanel, PanelEmpty } from "../../shell/main-panel.tsx"
import { Button } from "../../ui/button.tsx"
import { toast } from "../../ui/toast.tsx"
import { DeletePaperDialog } from "./delete-dialog.tsx"
import { downloadPaper } from "./download.ts"
import { type CardActions, NewPaperTile, PaperCard, type PaperCardView } from "./paper-card.tsx"
import { NoResults, PaperSearch, ResultCount, matchesSearch } from "./search.tsx"

export const PAPERS: DataKey = ["papers"]

export function usePapers(userId: UserId) {
  return usePersonQuery(userId, PAPERS, async (request) => {
    const res = await request("/api/papers")
    if (!res.ok) throw new Error(`/api/papers ${res.status}`)
    return ((await res.json()) as { papers: PaperCardView[] }).papers
  })
}

/** Rename and delete show at once; every command then re-reads the library and the favorites. */
function usePaperCommands(userId: UserId) {
  const cache = usePersonCache(userId)
  const create = useCommand("paper.create", { userId })
  const rename = useCommand("paper.rename", { userId })
  const duplicate = useCommand("paper.duplicate", { userId })
  const remove = useCommand("paper.delete", { userId })

  const patch = async (fn: (cards: PaperCardView[]) => PaperCardView[]) => {
    await cache.cancel(PAPERS)
    cache.set<PaperCardView[]>(PAPERS, (cards) => cards && fn(cards))
  }
  const settle = async (sent: Promise<unknown>) => {
    try {
      await sent
    } catch {
      toast(t`Couldn't save that change. Try again.`)
    } finally {
      await Promise.all([cache.invalidate(PAPERS), cache.invalidate(FAVORITES)])
    }
  }

  return {
    creating: create.isPending,
    create: () => settle(create.send({ kind: "cv" })),
    duplicate: (id: string) => settle(duplicate.send({ paperId: id as PaperId })),
    rename: async (id: string, title: string) => {
      await patch((cards) => cards.map((c) => (c.id === id ? { ...c, title } : c)))
      await settle(rename.send({ paperId: id as PaperId, title }))
    },
    remove: async (id: string) => {
      await patch((cards) => cards.filter((c) => c.id !== id))
      await settle(remove.send({ paperId: id as PaperId }))
    },
  }
}

/** W3.1 to W3.7: the grid of Papers with New, the card menu, inline rename and folded search. */
export function PaperLibrary({
  userId,
  query,
  onQuery,
}: {
  userId: UserId
  query: string
  onQuery: (next: string) => void
}) {
  const navigate = useNavigate()
  const papers = usePapers(userId)
  const commands = usePaperCommands(userId)
  // The input owns its text so a route update never resets it mid-composition.
  const [text, setText] = useState(query)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<PaperCardView | null>(null)

  const search = (next: string) => {
    setText(next)
    onQuery(next)
  }
  const actions: CardActions = {
    open: (id) => void navigate({ to: "/paper/$id", params: { id } }),
    startRename: setRenaming,
    rename: (id, title) => {
      setRenaming(null)
      if (title) void commands.rename(id, title)
    },
    duplicate: (id) => void commands.duplicate(id),
    askDelete: setDeleting,
    download: (card) => void downloadPaper(userId, card.id, card.title, "pdf"),
  }

  const searching = text.trim() !== ""
  const cards = (papers.data ?? []).filter((card) => matchesSearch(card.title, text))
  const [now] = useState(() => new Date())

  return (
    <MainPanel
      title={t`Paper`}
      actions={
        <>
          <PaperSearch value={text} onChange={search} />
          {/* Outline, not accent: the New paper tile leads, but it scrolls away and hides while searching. */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => void commands.create()}
            disabled={commands.creating}
          >
            <Trans>New</Trans>
          </Button>
        </>
      }
    >
      {papers.isError ? (
        <PanelEmpty>
          <Trans>Your papers didn't load. Reload the page to try again.</Trans>
        </PanelEmpty>
      ) : papers.isPending ? null : searching && cards.length === 0 ? (
        <NoResults query={text} onClear={() => search("")} />
      ) : (
        <div className="flex flex-col gap-4 px-8 py-6 max-sm:px-4 max-sm:py-4">
          {searching && <ResultCount count={cards.length} query={text} />}
          <ul
            aria-label={t`Papers`}
            className="grid grid-cols-[repeat(auto-fill,199px)] gap-x-6 gap-y-7 max-sm:grid-cols-2 max-sm:gap-x-4 max-sm:gap-y-6"
          >
            {!searching && (
              <NewPaperTile onCreate={() => void commands.create()} busy={commands.creating} />
            )}
            {cards.map((card) => (
              <PaperCard
                key={card.id}
                card={card}
                renaming={renaming === card.id}
                actions={actions}
                now={now}
              />
            ))}
          </ul>
        </div>
      )}
      <DeletePaperDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null)
        }}
        onConfirm={() => {
          if (deleting) void commands.remove(deleting.id)
        }}
      />
    </MainPanel>
  )
}
