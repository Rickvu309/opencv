import { createFileRoute } from "@tanstack/react-router"
import { ApplyBoard } from "../../features/apply/board.tsx"

export const Route = createFileRoute("/_app/apply")({
  component: ApplyBoard,
})
