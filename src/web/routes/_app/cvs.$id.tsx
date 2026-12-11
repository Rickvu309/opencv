import { t } from "@lingui/core/macro"
import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { useChats } from "../../features/coach/api.ts"
import { Workspace } from "../../features/coach/workspace.tsx"
import { useCompact } from "../../lib/compact.ts"
import { titled } from "../../lib/page-title.ts"

export const Route = createFileRoute("/_app/cvs/$id")({
  head: titled(() => t`My CVs`),
  component: CvRoute,
})

/**
 * One CV in the workspace, beside its newest chat, or a new chat when it has none. Phones open
 * the full editor, which has the Coach in a sheet.
 */
function CvRoute() {
  const { id } = Route.useParams()
  const compact = useCompact()
  const navigate = useNavigate()
  const chats = useChats(!compact, id)
  const [fresh] = useState(() => crypto.randomUUID())
  useEffect(() => {
    if (compact) void navigate({ to: "/cvs/$id/edit", params: { id }, replace: true })
  }, [compact, id, navigate])
  if (compact || chats.isPending) return null
  const latest = chats.data?.[0]?.id
  const chatId = latest ?? fresh
  return (
    <Workspace key={`${id}:${chatId}`} chatId={chatId} paperId={id} fresh={latest === undefined} />
  )
}
