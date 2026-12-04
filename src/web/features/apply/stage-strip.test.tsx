// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { afterEach, expect, test } from "vitest"
import type { StageId } from "../../../domain/apply/stages.ts"
import { StageStrip } from "./stage-strip.tsx"

afterEach(cleanup)

const COUNTS = { not_now: 3, maybe: 1, applied: 5, interview: 2, offer: 0, closed: 2 } as const

function Strip({ start = "maybe" }: { start?: StageId }) {
  const [current, setCurrent] = useState<StageId>(start)
  return (
    <>
      <StageStrip current={current} counts={COUNTS} onSelect={setCurrent} />
      <p data-testid="current">{current}</p>
    </>
  )
}

test("names every stage with its count, in board order, as one tablist", () => {
  render(<Strip />)
  const strip = screen.getByRole("tablist", { name: "Stages" })
  expect(strip).toBeTruthy()
  expect(screen.getAllByRole("tab").map((tab) => tab.getAttribute("aria-label"))).toEqual([
    "Not now, 3 jobs",
    "Maybe?, 1 job",
    "Applied, 5 jobs",
    "Interview, 2 jobs",
    "Offer, 0 jobs",
    "Closed, 2 jobs",
  ])
})

test("selects the current stage, and only it takes Tab focus", () => {
  render(<Strip start="interview" />)
  const tabs = screen.getAllByRole("tab")
  expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual([
    "false",
    "false",
    "false",
    "true",
    "false",
    "false",
  ])
  expect(tabs.map((tab) => tab.tabIndex)).toEqual([-1, -1, -1, 0, -1, -1])
  const selected = screen.getByRole("tab", { selected: true })
  expect(selected.getAttribute("aria-controls")).toBe("stage-panel-interview")
})

test("a tap picks a stage", async () => {
  const user = userEvent.setup()
  render(<Strip />)
  await user.click(screen.getByRole("tab", { name: "Offer, 0 jobs" }))
  expect(screen.getByTestId("current").textContent).toBe("offer")
  expect(screen.getByRole("tab", { selected: true }).getAttribute("aria-label")).toBe(
    "Offer, 0 jobs",
  )
})

test("arrow keys, Home and End move the selection and focus, wrapping at the ends", async () => {
  const user = userEvent.setup()
  render(<Strip start="closed" />)
  await user.tab()
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Closed, 2 jobs")

  await user.keyboard("{ArrowRight}")
  expect(screen.getByTestId("current").textContent).toBe("not_now")
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Not now, 3 jobs")

  await user.keyboard("{ArrowLeft}")
  expect(screen.getByTestId("current").textContent).toBe("closed")

  await user.keyboard("{Home}")
  expect(screen.getByTestId("current").textContent).toBe("not_now")

  await user.keyboard("{End}")
  expect(screen.getByTestId("current").textContent).toBe("closed")
  expect(document.activeElement?.getAttribute("aria-selected")).toBe("true")
})
