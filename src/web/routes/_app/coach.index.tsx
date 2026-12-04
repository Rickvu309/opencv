import { t } from "@lingui/core/macro"
import { createFileRoute } from "@tanstack/react-router"
import { CoachHome } from "../../features/coach/home.tsx"
import { titled } from "../../lib/page-title.ts"

export const Route = createFileRoute("/_app/coach/")({
  head: titled(() => t`Coach`),
  component: CoachHome,
})
