import { t } from "@lingui/core/macro"
import { createFileRoute } from "@tanstack/react-router"
import { TemplatesPage } from "../../features/paper/templates-page.tsx"
import { titled } from "../../lib/page-title.ts"

export const Route = createFileRoute("/_app/templates")({
  head: titled(() => t`Templates`),
  component: TemplatesRoute,
})

function TemplatesRoute() {
  const { me } = Route.useRouteContext()
  return <TemplatesPage userId={me.id} />
}
