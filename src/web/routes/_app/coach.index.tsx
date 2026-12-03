import { createFileRoute } from "@tanstack/react-router"
import { CoachHome } from "../../features/coach/home.tsx"

export const Route = createFileRoute("/_app/coach/")({
  component: CoachHome,
})
