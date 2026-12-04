import { t } from "@lingui/core/macro"
import { Outlet, createFileRoute, redirect, useChildMatches } from "@tanstack/react-router"
import { z } from "zod"
import { safeNext } from "../../domain/routes.ts"
import { AuthLayout } from "../features/auth/layout.tsx"
import { Login } from "../features/auth/login.tsx"
import { fetchMe } from "../lib/session.ts"
import { titled } from "../lib/page-title.ts"

const Search = z.object({
  next: z.string().optional(),
  email: z.string().optional(),
  error: z.string().optional(),
})

export const Route = createFileRoute("/login")({
  head: titled(() => t`Log in`),
  validateSearch: Search,
  beforeLoad: async ({ search }) => {
    const me = await fetchMe().catch(() => null)
    if (me && !me.needsName && me.setUp) {
      throw redirect({ href: safeNext(search.next) ?? me.startPath, replace: true })
    }
  },
  component: LoginRoute,
})

function LoginRoute() {
  const children = useChildMatches()
  const { next, email, error } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <AuthLayout>
      {children.length > 0 ? (
        <Outlet />
      ) : (
        <Login
          email={email}
          next={next}
          error={error}
          onCodeSent={(sentTo) =>
            void navigate({ to: "/login/code", search: { email: sentTo, next } })
          }
        />
      )}
    </AuthLayout>
  )
}
