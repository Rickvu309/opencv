// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, test, vi } from "vitest"
import type { QuestionOption } from "../../../domain/coach/events.ts"
import { QuestionCards } from "./question-cards.tsx"

afterEach(cleanup)

const OPTIONS: QuestionOption[] = [
  {
    id: "12",
    label: "Marketing intern",
    eyebrow: "12 | LUMIÈRE",
    detail: "Closes in 3 days",
    urgent: true,
  },
  { id: "14", label: "Growth analyst intern", eyebrow: "14 | NAMI LABS" },
  { id: "9", label: "Content marketing intern", eyebrow: "9 | KITE STUDIO" },
]

function setup() {
  const onAnswer = vi.fn()
  const onSomethingElse = vi.fn()
  render(
    <QuestionCards
      prompt="Which job should I tailor it for?"
      options={OPTIONS}
      allowOther
      onAnswer={onAnswer}
      onSomethingElse={onSomethingElse}
    />,
  )
  const card = (name: RegExp) => screen.getByRole("button", { name })
  return { onAnswer, onSomethingElse, card }
}

describe("W2.9 Question cards", () => {
  test("arrows move focus between cards and wrap", async () => {
    const { card } = setup()
    expect(document.activeElement).toBe(card(/Marketing intern/))
    await userEvent.keyboard("{ArrowDown}")
    expect(document.activeElement).toBe(card(/Growth analyst intern/))
    await userEvent.keyboard("{ArrowDown}{ArrowDown}")
    expect(document.activeElement).toBe(card(/Something else/))
    await userEvent.keyboard("{ArrowDown}")
    expect(document.activeElement).toBe(card(/^12/))
    await userEvent.keyboard("{ArrowUp}")
    expect(document.activeElement).toBe(card(/Something else/))
  })

  test("keeps one tab stop on the focused card", async () => {
    const { card } = setup()
    await userEvent.keyboard("{ArrowDown}")
    expect(card(/Growth analyst intern/).tabIndex).toBe(0)
    expect(card(/Marketing intern/).tabIndex).toBe(-1)
  })

  test("Enter answers with the card's label and its id", async () => {
    const { onAnswer } = setup()
    await userEvent.keyboard("{ArrowDown}{Enter}")
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith("Growth analyst intern", "14")
  })

  test("Something else hands over to the composer", async () => {
    const { onAnswer, onSomethingElse } = setup()
    await userEvent.keyboard("{End}{Enter}")
    expect(onSomethingElse).toHaveBeenCalledOnce()
    expect(onAnswer).not.toHaveBeenCalled()
  })

  test("shows the urgent detail in the urgency colour", () => {
    setup()
    expect(screen.getByText("Closes in 3 days").className).toContain("text-urgent")
  })
})
