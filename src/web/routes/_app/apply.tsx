import { t } from "@lingui/core/macro"
import { createFileRoute } from "@tanstack/react-router"
import { BoardFilter } from "../../../domain/apply/filter.ts"
import { ApplyBoard } from "../../features/apply/board.tsx"
import { titled } from "../../lib/page-title.ts"

export const Route = createFileRoute("/_app/apply")({
  head: titled(() => t`Apply`),
  validateSearch: (search): BoardFilter => BoardFilter.parse(search),
  component: ApplyRoute,
})

function ApplyRoute() {
  const { me } = Route.useRouteContext()
  return <ApplyBoard personId={me.id} />
}
