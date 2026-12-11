import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { logIn } from "./login.ts"

test("Start from scratch opens a new CV beside its chat, and the CV closes and comes back", async ({
  page,
  baseURL,
}) => {
  const headers = { origin: baseURL! }
  await logIn(page.request, `workspace-${randomUUID()}@example.test`)
  await page.request.post("/api/me/name", { headers, data: { name: "Linh Nguyen" } })
  await page.request.post("/api/me/setup", { headers, data: {} })

  await page.goto("/home")
  await page.getByRole("button", { name: /Start from scratch/ }).click()
  await page.waitForURL(/\/chats\/[0-9a-f-]{36}$/u)
  const cv = page.getByRole("region", { name: "New CV" })
  await expect(cv.locator(".paper-editable")).toBeVisible()
  await expect(cv.getByRole("status").filter({ hasText: "Saved" })).toBeVisible()
  const crumbs = page.getByRole("navigation", { name: "Breadcrumb" })
  await expect(crumbs).toHaveText("My CVs/New CV")
  await expect(
    page.getByRole("main").getByText("Help me write my CV", { exact: true }),
  ).toBeVisible()

  // The CV was made in the Writing template, and the chat remembers it after a reload.
  await page.reload()
  await expect(cv.locator(".paper-editable")).toBeVisible()

  await cv.getByRole("button", { name: "Close CV" }).click()
  await expect(cv).toHaveCount(0)
  await page.getByRole("button", { name: "Show CV" }).click()
  await expect(cv.locator(".paper-editable")).toBeVisible()

  // The expand button opens the full editor for this CV.
  await cv.getByRole("link", { name: "Open the full editor" }).click()
  await expect(page).toHaveURL(/\/cvs\/[0-9a-f-]{36}\/edit$/u)
})

test("a CV from My CVs opens in the workspace with a new chat", async ({ page, baseURL }) => {
  const headers = { origin: baseURL! }
  await logIn(page.request, `workspace-${randomUUID()}@example.test`)
  await page.request.post("/api/me/name", { headers, data: { name: "Linh Nguyen" } })
  await page.request.post("/api/me/setup", { headers, data: {} })
  const created = await page.request.post("/api/commands/paper.create", {
    headers,
    data: { commandId: randomUUID(), input: { kind: "cv", title: "Marketing CV" } },
  })
  expect(created.status()).toBe(200)

  await page.goto("/cvs")
  await page.getByRole("link", { name: "Marketing CV" }).click()
  await expect(page).toHaveURL(/\/cvs\/[0-9a-f-]{36}$/u)
  await expect(
    page.getByRole("region", { name: "Marketing CV" }).locator(".paper-editable"),
  ).toBeVisible()
  await expect(page.getByRole("heading", { name: "Start your CV with Coach" })).toBeVisible()
  await expect(page.getByRole("textbox", { name: "Ask Coach anything" })).toHaveAttribute(
    "placeholder",
    "Ask for a change",
  )
})
