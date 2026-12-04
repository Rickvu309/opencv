import { t } from "@lingui/core/macro"
import type { Editor } from "@tiptap/core"
import { SquarePen } from "lucide-react"
import { type RefObject, useState } from "react"
import { COACH } from "../../../i18n/coach.ts"
import { IconButton } from "../../../ui/button.tsx"
import { useChats } from "../../coach/api.ts"
import { ChatThread, type OpenPaper } from "../../coach/chat.tsx"
import { CvIdeas } from "../import.tsx"
import { PendingChanges } from "./changes.tsx"
import { ChatList } from "./chat-list.tsx"
import { UsagePopover } from "./usage-popover.tsx"
import { useWritingDecoration } from "./writing-decoration.tsx"

/**
 * W4.1's Coach column beside the sheet: the chats on this Paper, the Weekly usage ring, a new
 * chat, the pending changes and the chat itself. Messages carry the Paper as context.
 */
export function EditorCoachPanel({
  editor,
  paper,
  selection,
  onSelectionUsed,
  inputRef,
  inSheet = false,
}: {
  editor: Editor
  paper: OpenPaper
  selection: string | null
  onSelectionUsed: () => void
  inputRef: RefObject<HTMLTextAreaElement | null>
  /** On a phone the panel fills a bottom sheet, which draws its own edge. */
  inSheet?: boolean
}) {
  const chats = useChats(true, paper.id)
  const [picked, setPicked] = useState<string | null>(null)
  const [fresh] = useState(() => crypto.randomUUID())
  const [writing, setWriting] = useState<string | null>(null)
  useWritingDecoration(editor, writing)
  const chatId = picked ?? chats.data?.[0]?.id ?? fresh

  return (
    <aside
      aria-label={t`Coach`}
      className={
        inSheet
          ? "flex h-full flex-col overflow-hidden"
          : "flex h-full w-[360px] shrink-0 flex-col overflow-hidden rounded-18 border border-line bg-card shadow-card"
      }
    >
      <header className="flex h-12 shrink-0 items-center gap-1 px-3">
        <ChatList paperId={paper.id} kind={paper.kind} onPick={setPicked} />
        <span className="ml-auto" />
        <UsagePopover />
        <IconButton
          label={COACH.newChat}
          icon={<SquarePen size={15} strokeWidth={1.5} />}
          onClick={() => setPicked(crypto.randomUUID())}
        />
      </header>
      <PendingChanges editor={editor} paperId={paper.id} />
      <div className="min-h-0 flex-1">
        {!chats.isPending && (
          <ChatThread
            key={chatId}
            chatId={chatId}
            layout="panel"
            paper={paper}
            selection={selection}
            onSelectionUsed={onSelectionUsed}
            inputRef={inputRef}
            onWriting={setWriting}
            empty={paper.kind === "cv" ? CvIdeas : undefined}
          />
        )}
      </div>
    </aside>
  )
}
