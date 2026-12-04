// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query"
import { RouterProvider, createMemoryHistory } from "@tanstack/react-router"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { appQueryClient } from "./lib/person-query.ts"
import { createAppRouter } from "./router.ts"

const login = vi.hoisted(() => ({ throws: false }))

vi.mock("./features/auth/login.tsx", () => ({
  Login: () => {
    if (login.throws) throw new Error("login exploded: secret detail")
    return <p>Login form</p>
  },
}))

function open(path: string) {
  const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }))
  render(
    <QueryClientProvider client={appQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

afterEach(() => {
  cleanup()
  login.throws = false
  vi.restoreAllMocks()
})

describe("app router", () => {
  it("shows a calm crash page when a route throws, and logs the error without showing it", async () => {
    login.throws = true
    const logged = vi.spyOn(console, "error").mockImplementation(() => {})
    open("/login")

    expect(
      await screen.findByRole("heading", { name: "Something broke on this page." }),
    ).toBeTruthy()
    expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy()
    expect(screen.getByRole("link", { name: "Go to Apply" }).getAttribute("href")).toBe("/apply")
    expect(screen.queryByText(/secret detail/)).toBeNull()
    expect(
      logged.mock.calls.some(([error]) => String(error).includes("login exploded: secret detail")),
    ).toBe(true)
  })

  it("answers an unknown address with a way back to Apply", async () => {
    open("/no-such-page")

    expect(await screen.findByRole("heading", { name: "This page doesn’t exist" })).toBeTruthy()
    expect(screen.getByText("The link may be old, or the address has a typo.")).toBeTruthy()
    expect(screen.getByRole("link", { name: "Go to Apply" }).getAttribute("href")).toBe("/apply")
    await waitFor(() => expect(document.title).toBe("Page not found · opencv"))
  })

  it("names the page in the tab title", async () => {
    open("/login")

    await screen.findByText("Login form")
    await waitFor(() => expect(document.title).toBe("Log in · opencv"))
  })
})
