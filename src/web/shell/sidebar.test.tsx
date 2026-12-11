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
import { afterEach, describe, expect, test, vi } from "vitest"
import type { FavoriteView } from "./favorites.tsx"
import { Sidebar } from "./sidebar.tsx"

const chats = vi.hoisted(() => ({
  data: [
    { id: "c1", title: "Product intern CV", paperId: "p1", updatedAt: "2026-12-10T00:00:00Z" },
    { id: "c2", title: "Tighten my summary", paperId: null, updatedAt: "2026-12-09T00:00:00Z" },
  ] as { id: string; title: string; paperId: string | null; updatedAt: string }[],
}))
const pins = vi.hoisted(() => ({
  list: [] as { id: string; number: number; role: string; company: string }[],
}))

vi.mock("../features/coach/api.ts", () => ({
  useChats: () => ({ data: chats.data, isPending: false }),
  useUsage: () => ({ data: { plan: "free" } }),
}))
vi.mock("../features/apply/card-menu.tsx", () => ({ usePinnedJobs: () => pins.list }))
vi.mock("./search.tsx", () => ({ openSearch: vi.fn() }))
vi.mock("../features/project/api.ts", () => ({
  PROJECTS: ["projects"],
  useProjects: () => ({ data: [{ id: "pr1", name: "Product roles", items: [] }] }),
}))
vi.mock("../lib/use-command.ts", () => ({ useCommand: () => ({ send: vi.fn() }) }))
vi.mock("../lib/person-query.ts", () => ({ usePersonCache: () => ({ invalidate: vi.fn() }) }))

afterEach(() => {
  cleanup()
  pins.list = []
})

const FAVORITES: FavoriteView[] = [
  {
    targetId: "5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b",
    kind: "paper",
    title: "Junior Marketing CV",
    number: null,
  },
]

function renderAt(path: string, favorites: FavoriteView[] = []) {
  const root = createRootRoute({
    component: () => (
      <>
        <Sidebar personId="p1" name="Linh Nguyen" favorites={favorites} />
        <Outlet />
      </>
    ),
  })
  const page = (p: string) => createRoute({ getParentRoute: () => root, path: p })
  const router = createRouter({
    routeTree: root.addChildren([
      page("/home"),
      page("/cvs"),
      page("/cvs/$id"),
      page("/templates"),
      page("/projects/$id"),
      page("/apply"),
      page("/apply/$jobNumber"),
      page("/chats/$chatId"),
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
  test("Home, My CVs and Apply select on their own route", async () => {
    const router = renderAt("/cvs")
    await waitFor(() => expect(current()).toEqual(["My CVs"]))

    await userEvent.click(screen.getByRole("link", { name: "Apply" }))
    await waitFor(() => expect(current()).toEqual(["Apply"]))
    expect(router.state.location.pathname).toBe("/apply")

    await userEvent.click(screen.getByRole("link", { name: "Home" }))
    await waitFor(() => expect(router.state.location.pathname).toBe("/home"))
  })

  test("lists recent chats and marks the open one", async () => {
    renderAt("/chats/c1")
    const chatList = await screen.findByRole("region", { name: "Chats" })
    const open = await screen.findByRole("link", { name: "Product intern CV" })
    expect(chatList.contains(open)).toBe(true)
    expect(open.getAttribute("href")).toBe("/chats/c1")
    expect(current()).toEqual(["Product intern CV"])
  })

  test("Favorites shows favorites and pinned jobs, and is left out when there are none", async () => {
    renderAt("/apply")
    await screen.findByRole("region", { name: "Chats" })
    expect(screen.queryByRole("region", { name: "Favorites" })).toBeNull()

    cleanup()
    pins.list = [{ id: "j1", number: 12, role: "Marketing intern", company: "Lumière" }]
    renderAt("/apply", FAVORITES)
    const favorites = await screen.findByRole("region", { name: "Favorites" })
    expect(favorites.textContent).toContain("Junior Marketing CV")
    const job = screen.getByRole("link", { name: "Marketing intern at Lumière" })
    expect(job.getAttribute("href")).toBe("/apply/12")
  })

  test("New chat opens Home", async () => {
    const router = renderAt("/apply")
    const [newChat] = await screen.findAllByRole("button", { name: "New chat" })
    await userEvent.click(newChat!)
    await waitFor(() => expect(router.state.location.pathname).toBe("/home"))
  })

  test("lists Projects, and Templates selects on its route", async () => {
    renderAt("/projects/pr1")
    const project = await screen.findByRole("link", { name: "Product roles" })
    expect(project.getAttribute("href")).toBe("/projects/pr1")
    expect(current()).toEqual(["Product roles"])
    await userEvent.click(screen.getByRole("link", { name: "Templates" }))
    await waitFor(() => expect(current()).toEqual(["Templates"]))
  })

  test("names the person's plan under their name", async () => {
    renderAt("/home")
    expect((await screen.findByText("Linh Nguyen")).parentElement?.textContent).toBe(
      "Linh NguyenFree",
    )
  })
})
