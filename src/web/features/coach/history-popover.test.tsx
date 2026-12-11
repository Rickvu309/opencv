// @vitest-environment jsdom
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router"
import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, test } from "vitest"
import type { Instant, Zone } from "../../../domain/time.ts"
import type { ChatSummary } from "./api.ts"
import { HistoryList, groupChats } from "./history-popover.tsx"

afterEach(cleanup)

// Thursday 3 December 2026, 9:41 in Ho Chi Minh City (UTC+7).
const NOW = "2026-12-03T02:41:00.000Z" as Instant
const HCM = "Asia/Ho_Chi_Minh" as Zone

const chat = (id: string, title: string, updatedAt: string): ChatSummary => ({
  id,
  title,
  paperId: null,
  updatedAt: updatedAt as Instant,
})

const CHATS = [
  chat("a", "Tailor my CV for Lumière", "2026-12-03T02:41:00.000Z"),
  // Still 2 December in UTC, already 3 December at 00:30 in Ho Chi Minh City.
  chat("b", "Prep for Local startup interview", "2026-12-02T17:30:00.000Z"),
  chat("c", "Rewrite my internship bullets", "2026-12-02T16:30:00.000Z"),
  chat("d", "Cover letter for Regional bank", "2026-11-27T03:00:00.000Z"),
  chat("e", "Which roles fit me?", "2026-11-26T03:00:00.000Z"),
]

const summary = (zone: Zone, query?: string) =>
  groupChats(CHATS, NOW, zone, query).map((g) => [g.group, g.chats.map((c) => `${c.id} ${c.time}`)])

describe("W2.2 chat history groups", () => {
  test("groups by the local date, with times as 9:41, weekday and Oct 21", () => {
    expect(summary(HCM)).toEqual([
      ["Today", ["a 9:41", "b 0:30"]],
      ["Yesterday", ["c Wed"]],
      ["Last 7 days", ["d Fri"]],
      ["Older", ["e Nov 26"]],
    ])
  })

  test("the same chats fall on other days in another zone", () => {
    expect(summary("UTC" as Zone)).toEqual([
      ["Today", ["a 2:41"]],
      ["Yesterday", ["b Wed", "c Wed"]],
      ["Last 7 days", ["d Fri"]],
      ["Older", ["e Nov 26"]],
    ])
  })

  test("search matches titles without accents and drops empty groups", () => {
    expect(summary(HCM, "lumiere")).toEqual([["Today", ["a 9:41"]]])
  })

  test("renders each group as a labelled section of chat links", async () => {
    const root = createRootRoute({
      component: () => (
        <HistoryList chats={CHATS} now={NOW} zone={HCM} query="" onPick={() => {}} />
      ),
    })
    const chatRoute = createRoute({ getParentRoute: () => root, path: "/chats/$chatId" })
    const router = createRouter({
      routeTree: root.addChildren([chatRoute]),
      history: createMemoryHistory({ initialEntries: ["/"] }),
    })
    render(<RouterProvider router={router} />)
    const today = await screen.findByRole("region", { name: "Today" })
    const link = within(today).getByRole("link", { name: /Tailor my CV for Lumière/ })
    expect(link.getAttribute("href")).toBe("/chats/a")
    expect(within(today).getByText("9:41")).toBeTruthy()
    expect(screen.getByRole("region", { name: "Yesterday" })).toBeTruthy()
  })
})
