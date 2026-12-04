import { createFileRoute } from "@tanstack/react-router"
import { MainPanel, PanelEmpty } from "../../shell/main-panel.tsx"

export const Route = createFileRoute("/_app/coach")({
  component: () => (
    <MainPanel title="Coach">
      <PanelEmpty>Your chats with the Coach show here.</PanelEmpty>
    </MainPanel>
  ),
})
