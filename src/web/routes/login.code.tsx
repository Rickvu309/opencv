import { type AnyRouter, createFileRoute, redirect, useRouter } from "@tanstack/react-router"
import { useEffect } from "react"
import { z } from "zod"
import { START_PAGES, safeNext, startPath } from "../../domain/routes.ts"
import { Code } from "../features/auth/code.tsx"

const Search = z.object({ email: z.string().optional(), next: z.string().optional() })

export const Route = createFileRoute("/login/code")({
  validateSearch: Search,
  beforeLoad: ({ search }) => {
    if (!search.email)
      throw redirect({ to: "/login", search: { next: search.next }, replace: true })
  },
  component: CodeRoute,
})

function CodeRoute() {
  const { email = "", next } = Route.useSearch()
  const router = useRouter()
  useEffect(() => preloadLanding(router, next), [router, next])
  return (
    <Code
      key={email}
      email={email}
      next={next}
      onChangeEmail={() => void router.navigate({ to: "/login", search: { email, next } })}
      onLoggedIn={(target) => void router.navigate({ href: target, replace: true })}
    />
  )
}

/**
 * Fetches the code for every page the sixth digit can land on while the person reads the
 * email, so logging in waits only for data. Nothing runs beforeLoad, so no session is needed.
 */
function preloadLanding(router: AnyRouter, next: string | undefined) {
  const target = safeNext(next)
  const paths = new Set(START_PAGES.map(startPath))
  if (target) paths.add(target.split(/[?#]/, 1)[0]!)
  for (const path of paths) {
    const [routes] = router.getMatchedRoutes(path)
    for (const route of routes) {
      void router.loadRouteChunk(route)?.catch(() => undefined)
    }
  }
}
