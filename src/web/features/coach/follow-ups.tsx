import { t } from "@lingui/core/macro"
import { CornerDownRight } from "lucide-react"

/** W2.8: Follow-ups under the last reply; each one sends itself. */
export function FollowUps({
  prompts,
  onSend,
  disabled = false,
}: {
  prompts: readonly string[]
  onSend: (prompt: string) => void
  disabled?: boolean
}) {
  if (prompts.length === 0) return null
  return (
    <ul className="flex flex-col gap-0.5" aria-label={t`Follow-ups`}>
      {prompts.map((prompt) => (
        <li key={prompt}>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onSend(prompt)}
            className="-mx-2 inline-flex min-h-8 max-w-full items-center max-sm:min-h-11 max-sm:py-2 gap-2.5 rounded-6 px-2 text-left text-14 text-ink-secondary transition-colors duration-150 ease-micro hover:bg-chip hover:text-ink disabled:pointer-events-none disabled:text-ink-muted"
          >
            <CornerDownRight aria-hidden size={14} strokeWidth={1.5} className="shrink-0" />
            <span className="truncate max-sm:whitespace-normal max-sm:wrap-break-word">
              {prompt}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
