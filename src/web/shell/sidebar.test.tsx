// @vitest-environment jsdom
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, test } from "vitest"
import type { FavoriteView } from "./favorites.tsx"
import { Sidebar } from "./sidebar.tsx"

afterEach(() => {
  cleanup()
  localStorage.clear()
})

const FAVORITES: FavoriteView[] = [
  {
    targetId: "5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b",
    kind: "paper",
    title: "Junior Marketing CV",
    number: null,
  },
  {
    targetId: "6f7a8b9c-0d1e-4f2a-9b3c-4d5e6f7a8b9c",
    kind: "job",
    title: "Lumière application",
    number: 12,
  },
]

function renderAt(path: string, favorites: FavoriteView[] = []) {
  const root = createRootRoute({
    component: () => (
      <>
        <Sidebar name="Linh Nguyen" favorites={favorites} />
        <Outlet />
      </>
    ),
  })
  const page = (p: string) => createRoute({ getParentRoute: () => root, path: p })
  const router = createRouter({
    routeTree: root.addChildren([
      page("/coach"),
      page("/paper"),
      page("/apply"),
      page("/settings/$section"),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  render(<RouterProvider router={router} />)
  return router
}

const current = () =>
  screen
    .getAllByRole("link")
    .filter((link) => link.getAttribute("aria-current") === "page")
    .map((link) => link.textContent)

describe("Sidebar", () => {
  test("the selected item follows the route", async () => {
    const router = renderAt("/paper")
    await waitFor(() => expect(current()).toEqual(["Paper"]))

    await userEvent.click(screen.getByRole("link", { name: "Apply" }))
    await waitFor(() => expect(current()).toEqual(["Apply"]))
    expect(router.state.location.pathname).toBe("/apply")

    await userEvent.click(screen.getByRole("link", { name: "Coach" }))
    await waitFor(() => expect(current()).toEqual(["Coach"]))
  })

  test("favorites render by entity kind and select on their own route", async () => {
    renderAt("/paper/5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b", FAVORITES)
    const cv = await screen.findByRole("link", { name: "Junior Marketing CV" })
    const job = screen.getByRole("link", { name: "Lumière application" })

    expect(cv.getAttribute("href")).toBe("/paper/5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b")
    expect(cv.querySelector("svg")?.classList.contains("lucide-file-text")).toBe(true)
    expect(job.getAttribute("href")).toBe("/apply/12")
    expect(job.querySelector("svg")?.classList.contains("lucide-briefcase")).toBe(true)
    expect(current()).toContain("Junior Marketing CV")
  })

  test("Favorites is left out while there are none", async () => {
    renderAt("/apply")
    await screen.findByRole("button", { name: "Your work" })
    expect(screen.queryByRole("button", { name: "Favorites" })).toBeNull()
  })

  test("a collapsed section stays collapsed after a reload", async () => {
    renderAt("/apply", FAVORITES)
    await userEvent.click(await screen.findByRole("button", { name: "Favorites" }))
    expect(screen.queryByRole("link", { name: "Lumière application" })).toBeNull()

    cleanup()
    renderAt("/apply", FAVORITES)
    const favorites = await screen.findByRole("button", { name: "Favorites" })
    expect(favorites.getAttribute("aria-expanded")).toBe("false")
    expect(screen.getByRole("button", { name: "Your work" }).getAttribute("aria-expanded")).toBe(
      "true",
    )
  })

  test("New chat opens Coach without reading as the current page", async () => {
    const router = renderAt("/apply")
    await userEvent.click(await screen.findByRole("button", { name: "New chat" }))
    await waitFor(() => expect(router.state.location.pathname).toBe("/coach"))
    expect(current()).toEqual(["Coach"])
  })
})
