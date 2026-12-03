import { createFileRoute } from "@tanstack/react-router"
import { MainPanel, PanelEmpty } from "../../shell/main-panel.tsx"

export const Route = createFileRoute("/_app/paper")({
  component: () => (
    <MainPanel title="Paper">
      <PanelEmpty>Your CVs and letters show here.</PanelEmpty>
    </MainPanel>
  ),
})
