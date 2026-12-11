import { Outlet, createFileRoute, useRouterState } from "@tanstack/react-router"
import { useEffect } from "react"
import { useCompact, useVisibleHeight } from "../lib/compact.ts"
import { requireSetUp } from "../lib/require-set-up.ts"
import { rememberAppPath } from "../lib/session.ts"
import { useFavorites } from "../shell/favorites.tsx"
import { SearchDialog } from "../shell/search.tsx"
import { SettingsNav } from "../shell/settings-nav.tsx"
import { Sidebar } from "../shell/sidebar.tsx"
import { useSidebarHidden } from "../shell/sidebar-state.ts"
import { TabBar } from "../shell/tab-bar.tsx"
import { rememberTab } from "../shell/tabs.ts"

export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ location }) => ({ me: await requireSetUp(location.href) }),
  component: AppShell,
})

function AppShell() {
  const { me } = Route.useRouteContext()
  const location = useRouterState({ select: (s) => s.location })
  const inSettings = location.pathname.startsWith("/settings")
  const favorites = useFavorites(me.id)
  const compact = useCompact()
  const hidden = useSidebarHidden()
  useVisibleHeight(compact)

  useEffect(() => {
    if (!inSettings) rememberAppPath(location.href)
    rememberTab(location.href)
  }, [inSettings, location.href])

  // One tree for both layouts, so turning a phone sideways past 640 px keeps the page's state.
  return (
    <div
      className={
        compact
          ? "flex h-(--app-height,100dvh) flex-col overflow-hidden bg-card pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]"
          : "flex h-dvh overflow-hidden bg-card pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]"
      }
    >
      {compact || hidden ? null : inSettings ? (
        <SettingsNav startPath={me.startPath} />
      ) : (
        <Sidebar personId={me.id} name={me.name} favorites={favorites} />
      )}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Outlet />
      </div>
      {compact && <TabBar name={me.name} />}
      <SearchDialog userId={me.id} />
    </div>
  )
}
