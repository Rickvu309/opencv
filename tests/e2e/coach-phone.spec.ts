import { randomUUID } from "node:crypto"
import { type Page, expect, test } from "@playwright/test"
import { logIn } from "./login.ts"

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

const REPLY = /Here is where I would start/u

async function ask(page: Page, text: string) {
  const input = page.getByRole("textbox", { name: "Ask Coach anything" })
  await expect(input).toHaveAttribute("enterkeyhint", "send")
  await input.fill(text)
  await page.keyboard.press("Enter")
  await page.waitForURL(/\/chats\/[0-9a-f-]{36}$/u)
  await expect(page.getByText(REPLY)).toBeVisible()
  return page.url().split("/").at(-1)!
}

const scrollsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)

test("Coach on a phone: send, read the reply, and switch chats from the history sheet", async ({
  page,
  baseURL,
}) => {
  const headers = { origin: baseURL! }
  await logIn(page.request, `coach-phone-${randomUUID()}@example.test`)
  await page.request.post("/api/me/name", { headers, data: { name: "Linh Nguyen" } })
  await page.request.post("/api/me/setup", { headers, data: {} })

  await page.goto("/home")
  await expect(page.getByRole("heading", { name: "Make a great CV" })).toBeVisible()
  const first = await ask(page, "Help me tighten my CV for marketing roles")
  await expect(
    page.getByRole("heading", { name: "Help me tighten my CV for marketing roles" }),
  ).toBeVisible()
  expect(await scrollsSideways(page)).toBe(false)

  // New chat sits in the header.
  await page.getByRole("link", { name: "New chat" }).tap()
  await expect(page).toHaveURL(/\/home$/u)
  const second = await ask(
    page,
    "Here is the posting https://careers.example.com/jobs/marketing-intern-2026-ho-chi-minh-city?utm_source=linkedin",
  )
  expect(second).not.toBe(first)
  // A long link wraps inside its bubble instead of pushing the page sideways.
  expect(await scrollsSideways(page)).toBe(false)

  // History opens as a sheet with the open chat checked, and a row switches chats.
  await page.getByRole("button", { name: "Chats" }).tap()
  const sheet = page.getByRole("dialog", { name: "Chats" })
  await expect(sheet).toBeVisible()
  await expect(sheet.getByRole("link", { name: /Here is the posting/u })).toHaveAttribute(
    "aria-current",
    "page",
  )
  await expect(sheet.getByRole("link", { name: /Help me tighten my CV/u })).not.toHaveAttribute(
    "aria-current",
  )
  await sheet.getByRole("link", { name: /Help me tighten my CV/u }).tap()
  await expect(page).toHaveURL(new RegExp(`/chats/${first}$`, "u"))
  await expect(sheet).toHaveCount(0)
  await expect(page.getByText(REPLY)).toBeVisible()
})

test("a phone chat follows the newest message, and Jump to latest returns after scrolling up", async ({
  page,
  baseURL,
}) => {
  const headers = { origin: baseURL! }
  await logIn(page.request, `coach-phone-${randomUUID()}@example.test`)
  await page.request.post("/api/me/name", { headers, data: { name: "Linh Nguyen" } })
  await page.request.post("/api/me/setup", { headers, data: {} })
  await page.goto("/home")
  await ask(page, "Help me tighten my CV for marketing roles")
  await page.getByRole("textbox", { name: "Ask Coach anything" }).fill("And for a brand role?")
  await page.keyboard.press("Enter")
  await expect(page.getByText(REPLY)).toHaveCount(2)

  // A short window, as with the keyboard open: the chat stays at its newest message.
  await page.setViewportSize({ width: 390, height: 420 })
  const newest = page.getByText(REPLY).last()
  await expect(newest).toBeInViewport()
  const jump = page.getByRole("button", { name: "Jump to latest" })
  await expect(jump).toHaveCount(0)

  // Scrolled up to the chat's first line, it stops following and offers the way back.
  await page.getByText(/^Today /u).scrollIntoViewIfNeeded()
  await expect(newest).not.toBeInViewport()
  await expect(jump).toBeVisible()
  await jump.tap()
  await expect(newest).toBeInViewport()
  await expect(jump).toHaveCount(0)
  // The jump keeps the composer focused, so a phone's keyboard stays up.
  await expect(page.getByRole("textbox", { name: "Ask Coach anything" })).toBeFocused()
})
