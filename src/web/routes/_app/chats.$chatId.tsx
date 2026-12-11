import { t } from "@lingui/core/macro"
import { createFileRoute } from "@tanstack/react-router"
import { CoachChat } from "../../features/coach/chat.tsx"
import { Workspace } from "../../features/coach/workspace.tsx"
import { useCompact } from "../../lib/compact.ts"
import { titled } from "../../lib/page-title.ts"

export const Route = createFileRoute("/_app/chats/$chatId")({
  head: titled(() => t`Chat`),
  component: ChatRoute,
})

/** A chat, with the CV it writes open beside it. Phones show the chat and open the CV on its own. */
function ChatRoute() {
  const { chatId } = Route.useParams()
  const compact = useCompact()
  return compact ? (
    <CoachChat key={chatId} chatId={chatId} />
  ) : (
    <Workspace key={chatId} chatId={chatId} />
  )
}
