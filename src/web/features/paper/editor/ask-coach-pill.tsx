import type { Editor } from "@tiptap/core"
import { MessageCircle } from "lucide-react"
import { useEffect, useState } from "react"
import { COACH } from "../../../i18n/coach.ts"

type Pill = { readonly top: number; readonly left: number; readonly text: string }

/** W4.12: a selection on the page offers Ask Coach, which opens the panel with it as context. */
export function AskCoachPill({
  editor,
  onAsk,
}: {
  editor: Editor
  onAsk: (selection: string) => void
}) {
  const [pill, setPill] = useState<Pill | null>(null)

  useEffect(() => {
    const update = () => {
      const { from, to, empty } = editor.state.selection
      const text = empty ? "" : editor.state.doc.textBetween(from, to, " ").trim()
      if (!text || editor.view.composing) {
        setPill(null)
        return
      }
      const end = editor.view.coordsAtPos(to)
      setPill({ top: end.top - 4, left: end.right + 12, text: text.normalize("NFC") })
    }
    const hide = () => setPill(null)
    editor.on("selectionUpdate", update)
    editor.on("blur", hide)
    return () => {
      editor.off("selectionUpdate", update)
      editor.off("blur", hide)
    }
  }, [editor])

  if (!pill) return null
  return (
    <button
      type="button"
      style={{ top: pill.top, left: pill.left }}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        onAsk(pill.text)
        setPill(null)
      }}
      className="fixed z-40 inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-card px-3 text-13 font-medium text-ink shadow-menu transition-[background-color,transform] duration-150 ease-micro hover:bg-chip active:scale-[0.97] motion-reduce:active:scale-100"
    >
      <MessageCircle aria-hidden size={14} strokeWidth={1.5} />
      {COACH.askCoach}
    </button>
  )
}
