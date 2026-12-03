import { Outlet, createFileRoute, redirect, useRouterState } from "@tanstack/react-router"
import { useEffect } from "react"
import { fetchMe, knownMe, rememberAppPath } from "../lib/session.ts"
import { BottomBar } from "../shell/bottom-bar.tsx"
import { useFavorites } from "../shell/favorites.tsx"
import { SettingsNav } from "../shell/settings-nav.tsx"
import { Sidebar } from "../shell/sidebar.tsx"
import { Toaster } from "../ui/toast.tsx"

export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ location }) => {
    let me = await knownMe()
    // The first run changes the person, so a cached unfinished one is fetched again.
    if (me && (me.needsName || !me.setUp)) me = await fetchMe()
    if (!me) throw redirect({ to: "/login", search: { next: location.href }, replace: true })
    if (me.needsName || !me.setUp) {
      throw redirect({ to: "/welcome", search: { next: location.href }, replace: true })
    }
    return { me }
  },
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
    <>
      <div className="grid h-dvh grid-cols-[244px_minmax(0,1fr)] overflow-hidden bg-surface">
        {inSettings ? (
          <SettingsNav startPath={me.startPath} />
        ) : (
          <Sidebar name={me.name} favorites={favorites} />
        )}
        <div className="flex min-h-0 min-w-0 flex-col pt-2 pr-2">
          <Outlet />
          <BottomBar />
        </div>
      </div>
      <Toaster />
    </>
  )
}
