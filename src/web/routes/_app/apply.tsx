import { createFileRoute } from "@tanstack/react-router"
import { BoardFilter } from "../../../domain/apply/filter.ts"
import { ApplyBoard } from "../../features/apply/board.tsx"

export const Route = createFileRoute("/_app/apply")({
  validateSearch: (search): BoardFilter => BoardFilter.parse(search),
  component: ApplyRoute,
})

function ApplyRoute() {
  const { me } = Route.useRouteContext()
  return <ApplyBoard personId={me.id} />
}
