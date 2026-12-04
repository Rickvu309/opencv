// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { afterEach, describe, expect, test, vi } from "vitest"
import { CoachHome } from "./home.tsx"

const send = vi.fn(async () => ({ kind: "started" }))
const navigate = vi.fn()

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }))
vi.mock("../../shell/main-panel.tsx", () => ({
  MainPanel: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}))
vi.mock("./history-popover.tsx", () => ({ ChatSwitcher: () => null }))
vi.mock("./api.ts", () => ({
  useMe: () => ({ id: "person-1" }),
  useSendMessage: () => send,
  useUsage: () => ({ data: { reached: false } }),
}))
vi.mock("../paper/library.tsx", () => ({
  usePapers: () => ({ data: [{ id: "paper-1", title: "Junior Marketing CV", kind: "cv" }] }),
}))
vi.mock("../../lib/person-query.ts", () => ({
  usePersonQuery: () => ({ data: [{ number: 12, label: "12  Marketing intern, Lumière" }] }),
}))

afterEach(() => {
  cleanup()
  send.mockClear()
})

const focused = (name: string) =>
  waitFor(() => expect(screen.getAllByRole("menuitem", { name })).toContain(document.activeElement))

/** Opens "+" from the keyboard, walks to a submenu and picks one of its items. */
async function pick(user: ReturnType<typeof userEvent.setup>, submenu: string, item: string) {
  screen.getByRole("button", { name: "Attach a file" }).focus()
  await user.keyboard("{ArrowDown}")
  await focused("Upload a file")
  while (document.activeElement?.textContent !== submenu) await user.keyboard("{ArrowDown}")
  await user.keyboard("{ArrowRight}")
  await focused(item)
  await user.keyboard("{Enter}")
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull())
}

describe("W2.4 on the Coach home", () => {
  test("+ opens the attach menu, and the first message carries the added Paper and job", async () => {
    const user = userEvent.setup()
    render(<CoachHome />)

    await pick(user, "Add from Paper", "Junior Marketing CV")
    await pick(user, "Add a job from Apply", "12 Marketing intern, Lumière")

    await waitFor(() =>
      expect(screen.getByRole("list", { name: "Context" }).textContent).toBe(
        "Junior Marketing CV12  Marketing intern, Lumière",
      ),
    )

    await user.type(screen.getByRole("textbox"), "What do you see attached?{Enter}")
    await waitFor(() => expect(send).toHaveBeenCalledOnce())
    expect(send).toHaveBeenCalledWith(expect.any(String), {
      messageId: expect.any(String),
      text: "What do you see attached?",
      fileIds: [],
      context: { paperId: "paper-1", jobNumbers: [12] },
    })
    await waitFor(() => expect(screen.queryByRole("list", { name: "Context" })).toBeNull())
  })
})
