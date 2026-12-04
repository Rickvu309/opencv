import { createFileRoute, notFound, useRouter } from "@tanstack/react-router"
import { forgetLogin, postJson } from "../../lib/session.ts"
import { MainPanel } from "../../shell/main-panel.tsx"
import { settingsSection } from "../../shell/settings-nav.tsx"
import { Button } from "../../ui/button.tsx"

export const Route = createFileRoute("/_app/settings/$section")({
  beforeLoad: ({ params }) => {
    const section = settingsSection(params.section)
    if (!section) throw notFound()
    return { section }
  },
  component: SettingsRoute,
})

function SettingsRoute() {
  const { section } = Route.useRouteContext()
  return (
    <MainPanel>
      <div className="mx-auto flex w-[640px] max-w-full flex-col gap-6 px-4 py-10">
        <h1 className="text-24 font-semibold text-ink">{section.label}</h1>
        {section.id === "account" ? (
          <LogOutRow />
        ) : (
          <p className="text-14 text-ink-muted">Nothing to change here yet.</p>
        )}
      </div>
    </MainPanel>
  )
}

function LogOutRow() {
  const router = useRouter()
  async function logOut() {
    await postJson("/api/auth/sign-out", {})
    // Leave the shell first: clearing its queries while it is mounted refetches them as nobody.
    await router.navigate({ to: "/login" })
    forgetLogin()
  }
  return (
    <div className="flex items-center gap-4 rounded-10 border-[0.5px] border-line-soft bg-card px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-13 font-medium text-ink">Log out</p>
        <p className="text-12 text-ink-muted">Logged in on this device</p>
      </div>
      <Button variant="outline" size="sm" onClick={() => void logOut()}>
        Log out
      </Button>
    </div>
  )
}
