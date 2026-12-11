import { t } from "@lingui/core/macro"
import { createFileRoute } from "@tanstack/react-router"
import { ProjectPage } from "../../features/project/project-page.tsx"
import { titled } from "../../lib/page-title.ts"

export const Route = createFileRoute("/_app/projects/$id")({
  head: titled(() => t`Project`),
  component: ProjectRoute,
})

function ProjectRoute() {
  const { id } = Route.useParams()
  const { me } = Route.useRouteContext()
  return <ProjectPage key={id} userId={me.id} projectId={id} />
}
