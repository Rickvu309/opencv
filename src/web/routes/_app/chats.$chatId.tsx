import { t } from "@lingui/core/macro"
import { createFileRoute } from "@tanstack/react-router"
import { CoachChat } from "../../features/coach/chat.tsx"
import { titled } from "../../lib/page-title.ts"

export const Route = createFileRoute("/_app/chats/$chatId")({
  head: titled(() => t`Chat`),
  component: CoachChatRoute,
})

function CoachChatRoute() {
  const { chatId } = Route.useParams()
  return <CoachChat key={chatId} chatId={chatId} />
}
