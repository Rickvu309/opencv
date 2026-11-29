import { createFileRoute, redirect, useRouter } from "@tanstack/react-router"
import { z } from "zod"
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
