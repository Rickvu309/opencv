import { ChevronRight, Pencil } from "lucide-react"
import { type KeyboardEvent, useEffect, useRef, useState } from "react"
import type { QuestionOption } from "../../../domain/coach/events.ts"
import { COACH, closesInLine } from "../../i18n/coach.ts"
import { cx } from "../../ui/cx.ts"

export type QuestionCardsProps = {
  prompt: string
  options: readonly QuestionOption[]
  allowOther: boolean
  onAnswer: (label: string, optionId: string) => void
  onSomethingElse: () => void
}

const card =
  "flex w-full items-center gap-3 rounded-14 border border-line bg-card px-3.5 text-left " +
  "transition-[border-color,background-color] duration-150 ease-micro hover:border-line-strong hover:bg-field " +
  "outline-none focus-visible:border-action focus-visible:ring-1 focus-visible:ring-action"

/** "12 | LUMIÈRE" with the bar drawn as a rule. */
function Eyebrow({ text }: { text: string }) {
  const parts = text.split("|").map((p) => p.trim())
  return (
    <span className="flex items-center gap-2 text-11 font-medium tracking-[0.04em] text-ink-muted uppercase">
      {parts.map((part, i) => (
        <span key={i} className="flex items-center gap-2">
          {i > 0 && <span aria-hidden className="h-2.5 w-px bg-line-strong" />}
          {part}
        </span>
      ))}
    </span>
  )
}

/**
 * W2.9: a Question's choices. One stop in the tab order; arrows move between cards and
 * Enter answers. "Something else" hands the answer to the composer.
 */
export function QuestionCards({
  prompt,
  options,
  allowOther,
  onAnswer,
  onSomethingElse,
}: QuestionCardsProps) {
  const count = options.length + (allowOther ? 1 : 0)
  const [active, setActive] = useState(0)
  const refs = useRef<(HTMLButtonElement | null)[]>([])

  useEffect(() => {
    const focused = document.activeElement
    if (!focused || focused === document.body) refs.current[0]?.focus({ preventScroll: true })
  }, [])

  const move = (to: number) => {
    const next = (to + count) % count
    setActive(next)
    refs.current[next]?.focus()
  }

  const choose = (index: number) => {
    const option = options[index]
    if (option) onAnswer(option.label, option.id)
    else onSomethingElse()
  }

  const onKeyDown = (e: KeyboardEvent, index: number) => {
    if (e.key === "ArrowDown" || e.key === "ArrowRight") move(index + 1)
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") move(index - 1)
    else if (e.key === "Home") move(0)
    else if (e.key === "End") move(count - 1)
    else if (e.key === "Enter" || e.key === " ") choose(index)
    else return
    e.preventDefault()
  }

  const itemProps = (index: number) => ({
    ref: (el: HTMLButtonElement | null) => {
      refs.current[index] = el
    },
    type: "button" as const,
    tabIndex: index === active ? 0 : -1,
    onFocus: () => setActive(index),
    onKeyDown: (e: KeyboardEvent) => onKeyDown(e, index),
    onClick: () => choose(index),
  })

  return (
    <div role="group" aria-label={prompt} className="flex flex-col gap-2">
      {options.map((option, i) => (
        <button key={option.id} {...itemProps(i)} className={cx(card, "min-h-[60px] py-2.5")}>
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            {option.eyebrow && <Eyebrow text={option.eyebrow} />}
            <span className="truncate text-15 font-semibold text-ink max-sm:whitespace-normal max-sm:wrap-break-word">
              {option.label}
            </span>
          </span>
          {(option.detail || option.closesIn !== undefined) && (
            <span
              className={cx(
                "shrink-0 text-13",
                option.urgent ? "font-medium text-urgent" : "text-ink-muted",
              )}
            >
              {option.closesIn !== undefined ? closesInLine(option.closesIn) : option.detail}
            </span>
          )}
          <ChevronRight
            aria-hidden
            size={15}
            strokeWidth={1.5}
            className="shrink-0 text-ink-muted"
          />
        </button>
      ))}
      {allowOther && (
        <button {...itemProps(options.length)} className={cx(card, "h-[42px] gap-2.5")}>
          <Pencil aria-hidden size={14} strokeWidth={1.5} className="text-ink-secondary" />
          <span className="text-15 text-ink-secondary">{COACH.somethingElse}</span>
        </button>
      )}
    </div>
  )
}
