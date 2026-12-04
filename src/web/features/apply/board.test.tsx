// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router"
import { act, cleanup, render, screen } from "@testing-library/react"
import { useEffect, useState } from "react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { ApplySearch } from "../../../domain/apply/filter.ts"
import type { Board, BoardCard } from "../../../domain/apply/job.ts"
import { fetchMe, onPersonChange } from "../../lib/session.ts"
import { ApplyBoard } from "./board.tsx"

const card = (id: string, role: string): BoardCard =>
  ({
    id,
    version: 1,
    number: 1,
    stage: "maybe",
    role,
    company: "Lotus Bank",
    deadline: null,
    appliedOn: null,
    followUpOn: null,
    replyBy: null,
    closedOn: null,
    closeReason: null,
    notNowSince: null,
    createdAt: "2026-11-01T09:00:00.000Z",
    stageEnteredAt: "2026-11-01T09:00:00.000Z",
    lastActivityAt: "2026-11-01T09:00:00.000Z",
    rounds: [],
    cv: null,
  }) as unknown as BoardCard

const PEOPLE = {
  alice: { name: "Alice Tran", board: { version: 9, cards: [card("a1", "Associate PM intern")] } },
  bao: { name: "Bao Le", board: { version: 1, cards: [card("b1", "Data intern")] } },
} as const

let person: keyof typeof PEOPLE = "alice"
let boardReads = 0

beforeEach(() => {
  person = "alice"
  boardReads = 0
  vi.stubGlobal("fetch", async (path: string) => {
    if (path === "/api/me") {
      return Response.json({
        id: person,
        email: `${person}@example.test`,
        name: PEOPLE[person].name,
        needsName: false,
        setUp: true,
        startPath: "/apply",
        google: false,
      })
    }
    if (path === "/api/reads/board.read") {
      boardReads++
      const board: Board = { zone: "Asia/Ho_Chi_Minh", quietMoves: [], ...PEOPLE[person].board }
      return Response.json(board)
    }
    return new Response(null, { status: 404 })
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

let showPerson: (id: string) => void = () => {}

/** The board stays mounted while the shell moves to the next person, as it does on /apply. */
function Shell() {
  const [personId, setPersonId] = useState<string>("alice")
  useEffect(() => {
    showPerson = setPersonId
  }, [])
  return <ApplyBoard personId={personId} />
}

/** The board reads its filter and the open job from the app's routes, so the test has the same ones. */
function renderBoard(client: QueryClient) {
  const root = createRootRoute({ component: Outlet })
  const app = createRoute({ getParentRoute: () => root, id: "_app", component: Outlet })
  const apply = createRoute({
    getParentRoute: () => app,
    path: "apply",
    validateSearch: (search): ApplySearch => ApplySearch.parse(search),
    component: Shell,
  })
  const job = createRoute({ getParentRoute: () => apply, path: "$jobNumber" })
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([apply.addChildren([job])])]),
    history: createMemoryHistory({ initialEntries: ["/apply"] }),
  })
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

test.each([
  ["the cache drop runs", true],
  ["nothing drops the cache", false],
])(
  "after the tab's person changes, the board shows only the new person's jobs (%s)",
  async (_, drop) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const stop = drop ? onPersonChange(() => client.clear()) : () => {}
    await fetchMe()
    renderBoard(client)
    expect(await screen.findByText("Associate PM intern")).toBeTruthy()

    // Bao logs in on another tab; this tab's session check learns of it. Bao's board version (1)
    // is below Alice's floor (9), which must not keep Alice's board.
    person = "bao"
    await act(async () => {
      await fetchMe()
      showPerson("bao")
    })
    // Bao's own board.read lands, as the network log in the bug report shows.
    await act(() => client.invalidateQueries())

    expect(await screen.findByText("Data intern")).toBeTruthy()
    expect(screen.queryByText("Associate PM intern")).toBeNull()
    stop()
  },
)

test("after the tab's person changes, the board reads the new person's board a bounded number of times", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const stop = onPersonChange(() => client.clear())
  await fetchMe()
  renderBoard(client)
  expect(await screen.findByText("Associate PM intern")).toBeTruthy()

  person = "bao"
  boardReads = 0
  await act(async () => {
    await fetchMe()
    showPerson("bao")
  })
  expect(await screen.findByText("Data intern")).toBeTruthy()
  // A snapshot dropped against the last person's floor queues another read, forever.
  await act(() => new Promise((resolve) => setTimeout(resolve, 500)))
  expect(boardReads).toBeLessThanOrEqual(2)
  stop()
})
