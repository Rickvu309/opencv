import { useQuery } from "@tanstack/react-query"
import { Link, createFileRoute } from "@tanstack/react-router"
import { PaperEditor, type EditablePaper } from "../features/paper/editor/editor.tsx"
import type { UserId } from "../../domain/ids.ts"
import { requireSetUp } from "../lib/require-set-up.ts"
import { personFetch, personKey } from "../lib/session.ts"

/** The Paper editor fills the window, outside the app shell (W4.3). */
export const Route = createFileRoute("/paper/$id")({
  beforeLoad: async ({ location }) => ({ me: await requireSetUp(location.href) }),
  component: PaperRoute,
})

function PaperRoute() {
  const { id } = Route.useParams()
  const { me } = Route.useRouteContext()
  const paper = useQuery({
    queryKey: personKey(me.id, "paper", id),
    queryFn: async (): Promise<EditablePaper | null> => {
      const res = await personFetch(me.id, `/api/paper/${encodeURIComponent(id)}`)
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`/api/paper ${res.status}`)
      return (await res.json()) as EditablePaper
    },
    // The editor owns the text once open; a refetch would only rebuild it.
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
  })
  if (paper.isPending) return <div className="h-dvh bg-editor" />
  if (!paper.data) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-editor text-14 text-ink-secondary">
        This paper isn't here. It may have been deleted.
        <Link to="/paper" className="text-ink underline">
          Back to Papers
        </Link>
      </div>
    )
  }
  return <PaperEditor key={paper.data.id} paper={paper.data} userId={me.id as UserId} />
}
