import { createFileRoute } from "@tanstack/react-router"
import { JobDetailPage } from "../../features/apply/job-detail.tsx"

export const Route = createFileRoute("/_app/apply/$jobNumber")({
  component: JobDetailPage,
})
