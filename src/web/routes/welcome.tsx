import { t } from "@lingui/core/macro"
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router"
import { useCallback, useState } from "react"
import { z } from "zod"
import { safeNext } from "../../domain/routes.ts"
import { AuthLayout } from "../features/auth/layout.tsx"
import { Name } from "../features/auth/name.tsx"
import { Welcome } from "../features/auth/welcome.tsx"
import { fetchMe } from "../lib/session.ts"
import { titled } from "../lib/page-title.ts"

const Search = z.object({ next: z.string().optional() })

export const Route = createFileRoute("/welcome")({
  head: titled(() => t`Welcome`),
  validateSearch: Search,
  beforeLoad: async ({ search }) => {
    const me = await fetchMe()
    if (!me) throw redirect({ to: "/login", search: { next: search.next }, replace: true })
    if (!me.needsName && me.setUp) {
      throw redirect({ href: safeNext(search.next) ?? me.startPath, replace: true })
    }
    return { me }
  },
  component: WelcomeRoute,
})

function WelcomeRoute() {
  const { me } = Route.useRouteContext()
  const { next } = Route.useSearch()
  const router = useRouter()
  const [named, setNamed] = useState(!me.needsName)
  const ready = useCallback(
    (startPath: string) =>
      void router.navigate({ href: safeNext(next) ?? startPath, replace: true }),
    [router, next],
  )
  return (
    <AuthLayout>
      {named ? (
        <Welcome onReady={ready} />
      ) : (
        <Name initial={me.name} onDone={() => setNamed(true)} />
      )}
    </AuthLayout>
  )
}
