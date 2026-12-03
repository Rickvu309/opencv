import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { logIn } from "./login.ts"

test("the shell opens on the start page, follows the sidebar and keeps its place", async ({
  page,
  baseURL,
}) => {
  const api = page.request
  const headers = { origin: baseURL! }
  await logIn(api, `shell-${randomUUID()}@example.test`)
  await api.post("/api/me/name", { headers, data: { name: "Linh Nguyen" } })
  await api.post("/api/me/setup", { headers, data: {} })
  const favorite = { kind: "paper", targetId: randomUUID(), title: "Junior Marketing CV", on: true }
  const toggled = await api.post("/api/commands/favorite.toggle", {
    headers,
    data: { commandId: randomUUID(), input: favorite },
  })
  expect(toggled.status()).toBe(200)

  await page.goto("/")
  await expect(page).toHaveURL(/\/apply$/)
  const nav = page.getByRole("navigation", { name: "App" })
  await expect(nav.getByRole("link", { name: "Apply" })).toHaveAttribute("aria-current", "page")
  await expect(page.getByRole("heading", { name: "Apply" })).toBeVisible()

  await nav.getByRole("link", { name: "Paper" }).click()
  await expect(page).toHaveURL(/\/paper$/)
  await expect(page.getByRole("heading", { name: "Paper" })).toBeVisible()
  await expect(nav.getByRole("link", { name: "Junior Marketing CV" })).toBeVisible()

  await nav.getByRole("button", { name: "Favorites" }).click()
  await page.reload()
  await expect(nav.getByRole("button", { name: "Favorites" })).toHaveAttribute(
    "aria-expanded",
    "false",
  )
  await expect(nav.getByRole("link", { name: "Paper" })).toHaveAttribute("aria-current", "page")

  await nav.getByRole("link", { name: "Settings" }).click()
  await expect(page).toHaveURL(/\/settings\/preferences$/)
  const settings = page.getByRole("navigation", { name: "Settings" })
  await expect(settings.getByRole("link", { name: "Preferences" })).toHaveAttribute(
    "aria-current",
    "page",
  )
  await settings.getByRole("link", { name: "Back to app" }).click()
  await expect(page).toHaveURL(/\/paper$/)
})
