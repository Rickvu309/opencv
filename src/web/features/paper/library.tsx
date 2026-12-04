import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import type { UserId } from "../../../domain/ids.ts"
import type { PaperId } from "../../../domain/paper/ids.ts"
import { personFetch, personKey } from "../../lib/session.ts"
import { useCommand } from "../../lib/use-command.ts"
import { favoritesKey } from "../../shell/favorites.tsx"
import { MainPanel, PanelEmpty } from "../../shell/main-panel.tsx"
import { Button } from "../../ui/button.tsx"
import { toast } from "../../ui/toast.tsx"
import { DeletePaperDialog } from "./delete-dialog.tsx"
import { type CardActions, NewPaperTile, PaperCard, type PaperCardView } from "./paper-card.tsx"
import { NoResults, PaperSearch, ResultCount, matchesSearch } from "./search.tsx"

const papersKey = (userId: UserId) => personKey(userId, "papers")

export function usePapers(userId: UserId) {
  return useQuery({
    queryKey: papersKey(userId),
    queryFn: async () => {
      const res = await personFetch(userId, "/api/papers")
      if (!res.ok) throw new Error(`/api/papers ${res.status}`)
      return ((await res.json()) as { papers: PaperCardView[] }).papers
    },
  })
}

/** Rename and delete show at once; every command then re-reads the library and the favorites. */
function usePaperCommands(userId: UserId) {
  const client = useQueryClient()
  const create = useCommand("paper.create", { userId })
  const rename = useCommand("paper.rename", { userId })
  const duplicate = useCommand("paper.duplicate", { userId })
  const remove = useCommand("paper.delete", { userId })

  const papers = papersKey(userId)
  const patch = async (fn: (cards: PaperCardView[]) => PaperCardView[]) => {
    await client.cancelQueries({ queryKey: papers })
    client.setQueryData<PaperCardView[]>(papers, (cards) => cards && fn(cards))
  }
  const settle = async (sent: Promise<unknown>) => {
    try {
      await sent
    } catch {
      toast("Couldn't save that change. Try again.")
    } finally {
      await Promise.all([
        client.invalidateQueries({ queryKey: papers }),
        client.invalidateQueries({ queryKey: favoritesKey(userId) }),
      ])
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
  }

  const searching = text.trim() !== ""
  const cards = (papers.data ?? []).filter((card) => matchesSearch(card.title, text))
  const [now] = useState(() => new Date())

  return (
    <MainPanel
      title="Paper"
      actions={
        <>
          <PaperSearch value={text} onChange={search} />
          <Button
            variant="accent"
            size="sm"
            onClick={() => void commands.create()}
            disabled={commands.creating}
          >
            New
          </Button>
        </>
      }
    >
      {papers.isError ? (
        <PanelEmpty>Your papers didn't load. Reload the page to try again.</PanelEmpty>
      ) : papers.isPending ? null : searching && cards.length === 0 ? (
        <NoResults query={text} onClear={() => search("")} />
      ) : (
        <div className="flex flex-col gap-4 px-8 py-6">
          {searching && <ResultCount count={cards.length} query={text} />}
          <ul
            aria-label="Papers"
            className="grid grid-cols-[repeat(auto-fill,199px)] gap-x-6 gap-y-7"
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
