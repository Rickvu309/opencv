// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, test, vi } from "vitest"
import { Name } from "./name.tsx"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test("Continue on an empty name asks for the name and saves nothing", () => {
  const fetch = vi.fn()
  vi.stubGlobal("fetch", fetch)
  const onDone = vi.fn()
  render(<Name onDone={onDone} />)
  const button = screen.getByRole("button", { name: "Continue" })
  expect((button as HTMLButtonElement).disabled).toBe(false)
  fireEvent.click(button)
  expect(screen.getByRole("alert").textContent).toBe("Enter your name.")
  expect(fetch).not.toHaveBeenCalled()
  expect(onDone).not.toHaveBeenCalled()
})
