// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { afterEach, describe, expect, test, vi } from "vitest"
import { CoachHome } from "./home.tsx"

const send = vi.fn(async () => ({ kind: "started" }))
const create = vi.fn(async () => ({ result: { paperId: "new-cv" } }))
const navigate = vi.fn()

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }))
vi.mock("../../shell/main-panel.tsx", () => ({
  MainPanel: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}))
vi.mock("./history-popover.tsx", () => ({ PhoneChatActions: () => null }))
vi.mock("./api.ts", () => ({
  useMe: () => ({ id: "person-1" }),
  useSendMessage: () => send,
  useUsage: () => ({ data: { reached: false, plan: "free" } }),
  uploadFile: vi.fn(),
}))
vi.mock("../paper/library.tsx", () => ({
  PAPERS: ["papers"],
  usePapers: () => ({ data: [{ id: "paper-1", title: "Junior Marketing CV", kind: "cv" }] }),
}))
vi.mock("../../lib/use-command.ts", () => ({ useCommand: () => ({ send: create }) }))
vi.mock("../../lib/person-query.ts", () => ({
  usePersonQuery: () => ({ data: [{ number: 12, label: "12  Marketing intern, Lumière" }] }),
  usePersonCache: () => ({ invalidate: vi.fn(), get: () => [] }),
}))

afterEach(() => {
  cleanup()
  localStorage.clear()
  send.mockClear()
  create.mockClear()
  navigate.mockClear()
})

const focused = (name: string) =>
  waitFor(() => expect(screen.getAllByRole("menuitem", { name })).toContain(document.activeElement))

/** Opens the paperclip from the keyboard, walks to a submenu and picks one of its items. */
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

describe("Home", () => {
  test("the paperclip adds a Paper and a job, and the first message writes into that Paper", async () => {
    const user = userEvent.setup()
    render(<CoachHome />)

    await pick(user, "Add from Paper", "Junior Marketing CV")
    await pick(user, "Add a job from Apply", "12 Marketing intern, Lumière")

    await user.type(screen.getByRole("textbox"), "What do you see attached?{Enter}")
    await waitFor(() => expect(send).toHaveBeenCalledOnce())
    expect(create).not.toHaveBeenCalled()
    expect(send).toHaveBeenCalledWith(expect.any(String), {
      messageId: expect.any(String),
      text: "What do you see attached?",
      fileIds: [],
      context: { paperId: "paper-1", jobNumbers: [12], writing: { length: "one-page" } },
    })
  })

  test("Start from scratch makes a new CV in the Writing template and opens the chat", async () => {
    localStorage.setItem(
      "opencv.writing",
      JSON.stringify({ on: true, length: "two-pages", template: "modern" }),
    )
    const user = userEvent.setup()
    render(<CoachHome />)

    await user.click(screen.getByRole("button", { name: /Start from scratch/ }))
    await waitFor(() => expect(send).toHaveBeenCalledOnce())
    expect(create).toHaveBeenCalledWith({ kind: "cv", title: "New CV", template: "modern" })
    expect(send).toHaveBeenCalledWith(expect.any(String), {
      messageId: expect.any(String),
      text: "Help me write my CV",
      fileIds: [],
      context: { paperId: "new-cv", writing: { length: "two-pages" } },
    })
    expect(navigate).toHaveBeenCalledWith({
      to: "/chats/$chatId",
      params: { chatId: expect.any(String) },
    })
  })

  test("with Writing off a plain question makes no CV", async () => {
    localStorage.setItem("opencv.writing", JSON.stringify({ on: false }))
    const user = userEvent.setup()
    render(<CoachHome />)

    await user.type(screen.getByRole("textbox"), "How long should a CV be?{Enter}")
    await waitFor(() => expect(send).toHaveBeenCalledOnce())
    expect(create).not.toHaveBeenCalled()
    expect(send).toHaveBeenCalledWith(expect.any(String), {
      messageId: expect.any(String),
      text: "How long should a CV be?",
      fileIds: [],
      context: {},
    })
  })
})
