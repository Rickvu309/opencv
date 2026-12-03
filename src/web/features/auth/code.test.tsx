// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { Code } from "./code.tsx"

const EMAIL = "linh@example.test"

function respond(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }),
  )
}

beforeEach(() => {
  // input-otp measures the page for password managers; jsdom has no layout.
  document.elementFromPoint = () => null
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance", "Date"],
  })
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.startsWith("/api/login/code") && !init?.method) return respond({ waitMs: 15_000 })
      if (url === "/api/login/verify") return respond({ code: "wrong_code" }, 400)
      if (url === "/api/login/code") return respond({ email: EMAIL, waitMs: 15_000 })
      return respond({}, 404)
    }),
  )
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

function renderCode() {
  render(<Code email={EMAIL} onChangeEmail={() => undefined} onLoggedIn={() => undefined} />)
}

describe("the resend countdown", () => {
  test("ticks down from the server's wait and then opens Resend", async () => {
    renderCode()
    await advance(0)
    expect(screen.getByText("Resend in 0:15")).toBeTruthy()

    await advance(5_000)
    expect(screen.getByText("Resend in 0:10")).toBeTruthy()

    await advance(9_000)
    expect(screen.getByText("Resend in 0:01")).toBeTruthy()

    await advance(1_000)
    const resend = screen.getByRole("button", { name: "Resend" })
    expect((resend as HTMLButtonElement).disabled).toBe(false)
  })

  test("opens Send a new code after a wrong code once the wait runs out", async () => {
    renderCode()
    await advance(0)
    fireEvent.change(screen.getByLabelText("6-digit code"), { target: { value: "123456" } })
    await advance(0)
    expect(screen.getByText("That code is wrong or expired.")).toBeTruthy()
    const waiting = screen.getByRole("button", { name: /Send a new code in 0:1\d/ })
    expect((waiting as HTMLButtonElement).disabled).toBe(true)

    await advance(15_000)
    const send = screen.getByRole("button", { name: "Send a new code" })
    expect((send as HTMLButtonElement).disabled).toBe(false)
  })
})
