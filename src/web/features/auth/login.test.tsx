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
    await screen.findByText("Google sign-in isn't ready yet. Use your email for now."),
  ).toBeTruthy()
  expect(fetch).toHaveBeenCalledWith("/api/login/options")
})
