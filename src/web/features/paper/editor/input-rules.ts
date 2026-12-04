import { InputRule, inputRules } from "@tiptap/pm/inputrules"
import { type Plugin, TextSelection } from "@tiptap/pm/state"
import type { ListStyle, Numbering } from "../../../../domain/paper/lists.ts"
import { toggleList } from "./commands.ts"

/**
 * The only input rules the editor runs. Each needs the marker to be the whole start of a
 * paragraph and fires on the space after it, a word boundary, so no rule ever rewrites text
 * inside a word a Vietnamese input method is still building. Tiptap's own mark and node
 * extensions, with their mid-word rules such as `**bold**`, are not loaded.
 */
const LIST_RULES: readonly [RegExp, ListStyle, Numbering?][] = [
  [/^[-*•] $/, "bullet"],
  [/^1\. $/, "numbered", "1."],
  [/^1\) $/, "numbered", "1)"],
  [/^\[[ x]?\] $/, "check"],
]

function listRule([pattern, style, numbering]: (typeof LIST_RULES)[number]): InputRule {
  return new InputRule(
    pattern,
    (state, _match, start, end) => {
      const $start = state.doc.resolve(start)
      if ($start.parent.type.name !== "paragraph" || $start.parentOffset !== 0) return null
      if ($start.node(-1).type.name === "listItem") return null
      const tr = state.tr.delete(start, end)
      const next = state.apply(tr)
      let out = null
      toggleList(style, numbering ? { numbering } : {})(next, (wrapped) => {
        out = wrapped
      })
      if (!out) return null
      for (const step of (out as typeof tr).steps) tr.step(step)
      return tr.setSelection(TextSelection.create(tr.doc, start + 2))
    },
    { undoable: false },
  )
}

export function listInputRules(): Plugin {
  return inputRules({ rules: LIST_RULES.map(listRule) })
}
