// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, test } from "vitest"
import { Button } from "./button.tsx"
import { Sheet, SheetPopup, SheetTrigger } from "./sheet.tsx"

afterEach(cleanup)

function MoveSheet() {
  return (
    <>
      <Button>Before</Button>
      <Sheet>
        <SheetTrigger render={<Button>Move to</Button>} />
        <SheetPopup title="Move to">
          <button type="button">Applied</button>
          <button type="button">Interview</button>
        </SheetPopup>
      </Sheet>
    </>
  )
}

async function open() {
  const user = userEvent.setup()
  render(<MoveSheet />)
  const trigger = screen.getByRole("button", { name: "Move to" })
  await user.click(trigger)
  const sheet = await screen.findByRole("dialog", { name: "Move to" })
  return { user, trigger, sheet }
}

describe("Sheet", () => {
  test("opens from its trigger as a dialog named by its title, hiding the page behind", async () => {
    await open()
    expect(screen.getByRole("button", { name: "Applied" })).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Before" })).toBeNull()
  })

  test("keeps focus inside while open", async () => {
    const { user, sheet } = await open()
    await waitFor(() => expect(sheet.contains(document.activeElement)).toBe(true))
    for (let i = 0; i < 5; i++) {
      await user.tab()
      await waitFor(() => expect(sheet.contains(document.activeElement)).toBe(true))
    }
  })

  test("Escape closes it and returns focus to the trigger", async () => {
    const { user, trigger } = await open()
    await user.keyboard("{Escape}")
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(document.activeElement).toBe(trigger)
  })

  test("the Close button closes it", async () => {
    const { user, trigger } = await open()
    await user.click(screen.getByRole("button", { name: "Close" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(document.activeElement).toBe(trigger)
  })
})
