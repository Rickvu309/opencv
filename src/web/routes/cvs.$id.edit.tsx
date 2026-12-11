import { t } from "@lingui/core/macro"
import { Trans } from "@lingui/react/macro"
import { Link, createFileRoute } from "@tanstack/react-router"
import { PaperEditor, type EditablePaper } from "../features/paper/editor/editor.tsx"
import type { UserId } from "../../domain/ids.ts"
import { requireSetUp } from "../lib/require-set-up.ts"
import { pageTitle } from "../lib/page-title.ts"
import { usePersonQuery } from "../lib/person-query.ts"

/** The Paper editor fills the window, outside the app shell (W4.3). */
export const Route = createFileRoute("/cvs/$id/edit")({
  beforeLoad: async ({ location }) => ({ me: await requireSetUp(location.href) }),
  component: PaperRoute,
})

function PaperRoute() {
  const { id } = Route.useParams()
  const { me } = Route.useRouteContext()
  const paper = usePersonQuery(
    me.id,
    ["paper", id],
    async (request): Promise<EditablePaper | null> => {
      const res = await request(`/api/paper/${encodeURIComponent(id)}`)
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`/api/paper ${res.status}`)
      return (await res.json()) as EditablePaper
    },
    // The editor owns the text once open; a refetch would only rebuild it.
    { staleTime: Number.POSITIVE_INFINITY },
  )
  // The tab follows the Paper's name through renames, so React's own <title> carries it, not `head`.
  const title = <title>{pageTitle(paper.data?.title || t`Paper`)}</title>
  if (paper.isPending) return <div className="h-dvh bg-editor">{title}</div>
  if (!paper.data) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-editor text-14 text-ink-secondary">
        {title}
        <Trans>This paper isn't here. It may have been deleted.</Trans>
        <Link to="/cvs" className="text-ink underline">
          <Trans>Back to My CVs</Trans>
        </Link>
      </div>
    )
  }
  return (
    <>
      {title}
      <PaperEditor key={paper.data.id} paper={paper.data} userId={me.id as UserId} />
    </>
  )
}
