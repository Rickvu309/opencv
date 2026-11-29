import { createFileRoute, redirect, useRouter } from "@tanstack/react-router"
import { Button } from "../ui/button.tsx"
import { fetchMe, forgetLogin, postJson } from "../lib/session.ts"

// A stand-in start page until the app shell and the board land.
export const Route = createFileRoute("/apply")({
  beforeLoad: async ({ location }) => {
    const me = await fetchMe()
    if (!me) throw redirect({ to: "/login", search: { next: location.href }, replace: true })
    if (me.needsName || !me.setUp) {
      throw redirect({ to: "/welcome", search: { next: location.href }, replace: true })
    }
    return { me }
  },
  component: ApplyRoute,
})

function ApplyRoute() {
  const { me } = Route.useRouteContext()
  const router = useRouter()
  async function logOut() {
    await postJson("/api/auth/sign-out", {})
    forgetLogin()
    await router.navigate({ to: "/login" })
  }
  return (
    <main className="flex min-h-dvh flex-col items-start gap-3 bg-panel p-10">
      <h1 className="text-24 font-semibold">Apply</h1>
      <p className="text-14 text-ink-secondary">
        Logged in as <span className="font-medium text-ink">{me.name}</span> ({me.email})
      </p>
      <Button variant="outline" size="md" onClick={() => void logOut()}>
        Log out
      </Button>
    </main>
  )
}
