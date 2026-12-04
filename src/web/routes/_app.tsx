import { Outlet, createFileRoute, useNavigate, useRouterState } from "@tanstack/react-router"
import { useEffect } from "react"
import { useCompact, useVisibleHeight } from "../lib/compact.ts"
import { requireSetUp } from "../lib/require-set-up.ts"
import { rememberAppPath } from "../lib/session.ts"
import { BottomBar } from "../shell/bottom-bar.tsx"
import { FloatingCoachPanel, coachPanel } from "../shell/coach-panel.tsx"
import { useFavorites } from "../shell/favorites.tsx"
import { SettingsNav } from "../shell/settings-nav.tsx"
import { Sidebar } from "../shell/sidebar.tsx"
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
  useCoachPanelAsTab(compact)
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
          ? "flex h-(--app-height,100dvh) flex-col overflow-hidden bg-panel pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]"
          : "grid h-dvh grid-cols-[244px_minmax(0,1fr)] overflow-hidden bg-surface pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]"
      }
    >
      {compact ? null : inSettings ? (
        <SettingsNav startPath={me.startPath} />
      ) : (
        <Sidebar name={me.name} favorites={favorites} />
      )}
      <div
        className={
          compact
            ? "flex min-h-0 min-w-0 flex-1 flex-col"
            : "flex min-h-0 min-w-0 flex-col pt-2 pr-2"
        }
      >
        <Outlet />
        {!compact && <BottomBar />}
      </div>
      {compact ? (
        <TabBar name={me.name} />
      ) : (
        !location.pathname.startsWith("/coach") && <FloatingCoachPanel />
      )}
    </div>
  )
}

/**
 * Phones have no floating Coach panel, so a page that asks for it (Prep with Coach) opens
 * that chat in the Coach tab instead.
 */
function useCoachPanelAsTab(compact: boolean) {
  const navigate = useNavigate()
  useEffect(() => {
    if (!compact) return
    const openShown = () => {
      const chatId = coachPanel.readShown()
      if (!coachPanel.read() || !chatId) return
      coachPanel.toggle(false)
      void navigate({ to: "/coach/$chatId", params: { chatId } })
    }
    openShown()
    return coachPanel.subscribe(openShown)
  }, [compact, navigate])
}
