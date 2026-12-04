import { createFileRoute } from "@tanstack/react-router"
import { MainPanel, PanelEmpty } from "../../shell/main-panel.tsx"

export const Route = createFileRoute("/_app/apply")({
  component: () => (
    <MainPanel title="Apply">
      <PanelEmpty>Jobs you track show here.</PanelEmpty>
    </MainPanel>
  ),
})
