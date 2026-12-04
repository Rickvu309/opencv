import { Outlet, createFileRoute, useRouterState } from "@tanstack/react-router"
import { useEffect } from "react"
import { requireSetUp } from "../lib/require-set-up.ts"
import { rememberAppPath } from "../lib/session.ts"
import { BottomBar } from "../shell/bottom-bar.tsx"
import { FloatingCoachPanel } from "../shell/coach-panel.tsx"
import { useFavorites } from "../shell/favorites.tsx"
import { SettingsNav } from "../shell/settings-nav.tsx"
import { Sidebar } from "../shell/sidebar.tsx"

export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ location }) => ({ me: await requireSetUp(location.href) }),
  component: AppShell,
})

function AppShell() {
  const { me } = Route.useRouteContext()
  const location = useRouterState({ select: (s) => s.location })
  const inSettings = location.pathname.startsWith("/settings")
  const favorites = useFavorites(me.id)

  useEffect(() => {
    if (!inSettings) rememberAppPath(location.href)
  }, [inSettings, location.href])

  return (
    <div className="grid h-dvh grid-cols-[244px_minmax(0,1fr)] overflow-hidden bg-surface pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]">
      {inSettings ? (
        <SettingsNav startPath={me.startPath} />
      ) : (
        <Sidebar name={me.name} favorites={favorites} />
      )}
      <div className="flex min-h-0 min-w-0 flex-col pt-2 pr-2">
        <Outlet />
        <BottomBar />
      </div>
      {!location.pathname.startsWith("/coach") && <FloatingCoachPanel />}
    </div>
  )
}
