import { createFileRoute } from "@tanstack/react-router"
import { CoachChat } from "../../features/coach/chat.tsx"

export const Route = createFileRoute("/_app/coach/$chatId")({
  component: CoachChatRoute,
})

function CoachChatRoute() {
  const { chatId } = Route.useParams()
  return <CoachChat key={chatId} chatId={chatId} />
}
