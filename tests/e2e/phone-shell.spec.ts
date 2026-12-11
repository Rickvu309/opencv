import { randomUUID } from "node:crypto"
import { type Page, expect, test } from "@playwright/test"
import { logIn } from "./login.ts"

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

async function setUpPerson(page: Page, baseURL: string, name: string) {
  const headers = { origin: baseURL }
  await logIn(page.request, `phone-${randomUUID()}@example.test`)
  await page.request.post("/api/me/name", { headers, data: { name } })
  await page.request.post("/api/me/setup", { headers, data: {} })
}

test("the tab bar moves between Home, My CVs, Apply and You and keeps each tab's place", async ({
  page,
  baseURL,
}) => {
  await setUpPerson(page, baseURL!, "Linh Nguyen")
  await page.goto("/")
  await expect(page).toHaveURL(/\/home$/)
  const tabs = page.getByRole("navigation", { name: "App" })
  await expect(tabs.getByRole("link")).toHaveText(["Home", "My CVs", "Apply", "LNYou"])
  await expect(tabs.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page")

  await tabs.getByRole("link", { name: "Apply" }).tap()
  await expect(page).toHaveURL(/\/apply$/)
  // Phones get the tab bar in place of the sidebar.
  await expect(page.getByRole("button", { name: "New chat" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Hide sidebar" })).toBeHidden()

  await tabs.getByRole("link", { name: "My CVs" }).tap()
  await expect(page).toHaveURL(/\/cvs$/)
  await expect(page.getByRole("heading", { name: "My CVs" })).toBeVisible()
  await expect(tabs.getByRole("link", { name: "My CVs" })).toHaveAttribute("aria-current", "page")

  await tabs.getByRole("link", { name: "Home" }).tap()
  await expect(page).toHaveURL(/\/home$/)

  await tabs.getByRole("link", { name: "You" }).tap()
  await expect(page).toHaveURL(/\/you$/)
  await expect(page.getByRole("heading", { name: "Linh Nguyen" })).toBeVisible()

  // You lists every Settings page; one opens with a way back.
  const settings = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Settings" }) })
  await expect(settings.getByRole("link")).toHaveText([
    "Preferences",
    "Usage & limits",
    "Billing",
    "Account",
  ])
  await settings.getByRole("link", { name: "Billing" }).tap()
  await expect(page).toHaveURL(/\/settings\/billing$/)
  await expect(page.getByRole("heading", { name: "Billing" })).toBeVisible()
  // Below its first page the tab is the current section, not the current page.
  await expect(tabs.getByRole("link", { name: "You" })).toHaveAttribute("aria-current", "true")

  // Another tab and back: You reopens on Billing.
  await tabs.getByRole("link", { name: "Apply" }).tap()
  await expect(page).toHaveURL(/\/apply$/)
  await tabs.getByRole("link", { name: "You" }).tap()
  await expect(page).toHaveURL(/\/settings\/billing$/)

  // The back chevron, and tapping the tab you are on, both return to You's first page.
  await page.getByRole("link", { name: "Back to You" }).tap()
  await expect(page).toHaveURL(/\/you$/)
  await settings.getByRole("link", { name: "Account" }).tap()
  await expect(page).toHaveURL(/\/settings\/account$/)
  await tabs.getByRole("link", { name: "You" }).tap()
  await expect(page).toHaveURL(/\/you$/)
})

test("Settings on a phone opens as the list on the You tab", async ({ page, baseURL }) => {
  await setUpPerson(page, baseURL!, "Minh Tran")
  await page.goto("/settings")
  await expect(page).toHaveURL(/\/you$/)
  await expect(page.getByRole("heading", { name: "Minh Tran" })).toBeVisible()
})

test("a desktop window never shows the You page", async ({ page, baseURL }) => {
  await setUpPerson(page, baseURL!, "An Pham")
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/you")
  await expect(page).toHaveURL(/\/home$/)
  await expect(
    page.getByRole("navigation", { name: "App" }).getByRole("link", { name: "You" }),
  ).toHaveCount(0)
})
