// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, test, vi } from "vitest"
import { Composer, type ComposerMode } from "./composer.tsx"

afterEach(cleanup)

function setup(mode: ComposerMode, text = "") {
  const onSubmit = vi.fn(async () => true)
  const onStop = vi.fn()
  render(
    <Composer
      text={text}
      onText={() => {}}
      onSubmit={onSubmit}
      onStop={onStop}
      mode={mode}
      backLine="Coach is back Monday"
    />,
  )
  return { onSubmit, onStop }
}

describe("Composer", () => {
  test("W2.6 the Weekly limit leaves a disabled Coach is back Monday", () => {
    setup("limit", "Plan my week")
    const field = screen.getByRole("textbox", { name: "Coach is back Monday" })
    expect(field).toHaveProperty("disabled", true)
    expect(field.getAttribute("placeholder")).toBe("Coach is back Monday")
    expect(screen.getByRole("button", { name: "Send" })).toHaveProperty("disabled", true)
    expect(screen.getByRole("button", { name: "Attach a file" })).toHaveProperty("disabled", true)
  })

  test("W2.5 stays typeable while a Run works and offers Stop", async () => {
    const { onStop } = setup("working")
    const field = screen.getByRole("textbox")
    expect(field).toHaveProperty("disabled", false)
    expect(field.getAttribute("placeholder")).toBe("Coach is working. You can keep typing.")
    await userEvent.click(screen.getByRole("button", { name: "Stop" }))
    expect(onStop).toHaveBeenCalledOnce()
  })

  test("Enter sends the trimmed text", async () => {
    const { onSubmit } = setup("idle", "  Review my CV ")
    screen.getByRole("textbox").focus()
    await userEvent.keyboard("{Enter}")
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({ text: "Review my CV", fileIds: [] })
  })
})
