import { randomUUID } from "node:crypto"
import { type APIRequestContext, expect, type Page, test } from "@playwright/test"

/** Waits for the code screen, then for the code to reach the outbox. */
async function codeFor(page: Page, request: APIRequestContext, email: string): Promise<string> {
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible()
  let code: string | undefined
  await expect
    .poll(async () => {
      const res = await request.get(`/api/dev/outbox?to=${encodeURIComponent(email)}`)
      const [mail] = (await res.json()) as { code: string | null }[]
      code = mail?.code ?? undefined
      return code
    })
    .toMatch(/^\d{6}$/)
  return code!
}

test("a new email logs in, names itself, gets set up and lands on the start page", async ({
  page,
  request,
}) => {
  const email = `new-${randomUUID()}@example.test`
  await page.goto("/login")
  await page.getByLabel("Email").fill(email)
  await page.getByRole("button", { name: "Continue with email" }).click()
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible()
  await expect(page.getByText(/Resend in 0:1\d/)).toBeVisible()

  await page.getByLabel("6-digit code").fill(await codeFor(page, request, email))
  await expect(page.getByRole("heading", { name: "What's your name?" })).toBeVisible()
  await page.getByLabel("Full name").fill("Nguyễn Thị Linh")
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByText("Setting up your space.")).toBeVisible()
  await expect(page).toHaveURL(/\/apply$/)
  await expect(page.getByText("Nguyễn Thị Linh")).toBeVisible()
  const cookies = await page.context().cookies()
  expect(cookies.some((c) => c.name.endsWith("session_token"))).toBe(true)
})

test("a wrong code says so, and an expired session opens the logged-out dialog", async ({
  page,
  request,
}) => {
  const email = `back-${randomUUID()}@example.test`
  await page.goto("/login")
  await page.getByLabel("Email").fill(email)
  await page.getByRole("button", { name: "Continue with email" }).click()
  const code = await codeFor(page, request, email)
  const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, "0")
  await page.getByLabel("6-digit code").fill(wrong)
  await expect(page.getByText("That code is wrong or expired.")).toBeVisible()

  await page.getByLabel("6-digit code").fill(code)
  await page.getByLabel("Full name").fill("Linh Nguyen")
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page).toHaveURL(/\/apply$/)

  await page.context().clearCookies()
  await page.evaluate(() => window.dispatchEvent(new Event("focus")))
  await expect(page.getByRole("dialog", { name: "You've been logged out" })).toBeVisible()
})
