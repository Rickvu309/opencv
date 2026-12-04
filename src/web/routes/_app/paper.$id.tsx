import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { PaperSheet } from "../../features/paper/paper-card.tsx"
import { personFetch, personKey } from "../../lib/session.ts"
import { MainPanel, PanelEmpty } from "../../shell/main-panel.tsx"

type PaperPage = { readonly id: string; readonly title: string; readonly page: string }

/** The read-only page. The editor replaces it in OC-11. */
export const Route = createFileRoute("/_app/paper/$id")({
  component: PaperRoute,
})

function PaperRoute() {
  const { id } = Route.useParams()
  const { me } = Route.useRouteContext()
  const paper = useQuery({
    queryKey: personKey(me.id, "paper", id),
    queryFn: async (): Promise<PaperPage | null> => {
      const res = await personFetch(me.id, `/api/paper/${encodeURIComponent(id)}`)
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`/api/paper ${res.status}`)
      return (await res.json()) as PaperPage
    },
  })
  if (paper.isPending) return <MainPanel title="Paper">{null}</MainPanel>
  if (!paper.data) {
    return (
      <MainPanel title="Paper">
        <PanelEmpty>This paper isn't here. It may have been deleted.</PanelEmpty>
      </MainPanel>
    )
  }
  return (
    <MainPanel title={paper.data.title}>
      <div className="flex min-h-full justify-center bg-editor px-6 py-10">
        <PaperSheet
          html={paper.data.page}
          className="shadow-[0_1px_2px_rgb(0_0_0/0.06),0_10px_28px_rgb(0_0_0/0.06)]"
        />
      </div>
    </MainPanel>
  )
}
