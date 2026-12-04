import { createFileRoute } from "@tanstack/react-router"
import type { UserId } from "../../../domain/ids.ts"
import { PaperLibrary } from "../../features/paper/library.tsx"

type LibrarySearch = { q?: string }

export const Route = createFileRoute("/_app/paper/")({
  validateSearch: (search: Record<string, unknown>): LibrarySearch =>
    typeof search.q === "string" && search.q !== "" ? { q: search.q } : {},
  component: LibraryRoute,
})

function LibraryRoute() {
  const { me } = Route.useRouteContext()
  const { q = "" } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <PaperLibrary
      userId={me.id as UserId}
      query={q}
      onQuery={(next) => void navigate({ search: next ? { q: next } : {}, replace: true })}
    />
  )
}
