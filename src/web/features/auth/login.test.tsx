// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, test, vi } from "vitest"
import { Toaster } from "../../ui/toast.tsx"
import { Login } from "./login.tsx"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test("Continue with Google says Google isn't ready when the server has no Google client", async () => {
  const fetch = vi.fn(async () => Response.json({ google: null }))
  vi.stubGlobal("fetch", fetch)
  render(
    <>
      <Login onCodeSent={() => undefined} />
      <Toaster />
    </>,
  )
  fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }))
  expect(
    await screen.findByText("Google sign-in isn’t ready yet. Use your email for now."),
  ).toBeTruthy()
  expect(fetch).toHaveBeenCalledWith("/api/login/options")
})

test("Continue with email on an empty field asks for the email and sends nothing", () => {
  const fetch = vi.fn()
  vi.stubGlobal("fetch", fetch)
  const onCodeSent = vi.fn()
  render(<Login onCodeSent={onCodeSent} />)
  const button = screen.getByRole("button", { name: "Continue with email" })
  expect((button as HTMLButtonElement).disabled).toBe(false)
  fireEvent.click(button)
  expect(screen.getByRole("alert").textContent).toBe("Enter your email.")
  expect(document.activeElement).toBe(screen.getByLabelText("Email"))
  expect(fetch).not.toHaveBeenCalled()
  expect(onCodeSent).not.toHaveBeenCalled()
})
