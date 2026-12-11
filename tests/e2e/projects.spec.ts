import { randomUUID } from "node:crypto"
import { type Page, expect, test } from "@playwright/test"
import { logIn } from "./login.ts"

async function pickFromAdd(page: Page, submenu: string, item: string) {
  await page.getByRole("button", { name: "Add", exact: true }).click()
  await page.getByRole("menuitem", { name: submenu }).press("ArrowRight")
  await page.getByRole("menu", { name: submenu }).getByRole("menuitem", { name: item }).click()
  await expect(page.getByRole("menu")).toHaveCount(0)
}

test("a Project holds a CV and a chat, renames, lets them go, and deletes without them", async ({
  page,
  baseURL,
}) => {
  const headers = { origin: baseURL! }
  await logIn(page.request, `projects-${randomUUID()}@example.test`)
  await page.request.post("/api/me/name", { headers, data: { name: "Linh Nguyen" } })
  await page.request.post("/api/me/setup", { headers, data: {} })
  const created = await page.request.post("/api/commands/paper.create", {
    headers,
    data: { commandId: randomUUID(), input: { kind: "cv", title: "Product intern CV" } },
  })
  expect(created.status()).toBe(200)
  const sent = await page.request.post(`/api/coach/chats/${randomUUID()}/messages`, {
    headers,
    data: { messageId: randomUUID(), text: "Tighten my summary" },
  })
  expect(sent.ok()).toBe(true)

  await page.goto("/home")
  const nav = page.getByRole("navigation", { name: "App" })
  await nav.getByRole("button", { name: "New project" }).click()
  await page.getByRole("textbox", { name: "Project name" }).fill("Product roles")
  await page.getByRole("button", { name: "Create" }).click()
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/u)
  await expect(page.getByRole("heading", { name: "Product roles" })).toBeVisible()
  await expect(nav.getByRole("link", { name: "Product roles" })).toHaveAttribute(
    "aria-current",
    "page",
  )

  await pickFromAdd(page, "Add a CV", "Product intern CV")
  await pickFromAdd(page, "Add a chat", "Tighten my summary")
  const cvs = page.getByRole("region", { name: "CVs" })
  const chats = page.getByRole("main").getByRole("region", { name: "Chats" })
  await expect(cvs.getByRole("link")).toHaveText(["Product intern CV"])
  await expect(chats.getByRole("link")).toHaveText(["Tighten my summary"])
  await page.reload()
  await expect(cvs.getByRole("link")).toHaveText(["Product intern CV"])

  await page.getByRole("button", { name: "Project actions" }).click()
  await page.getByRole("menuitem", { name: "Rename" }).click()
  await page.getByRole("textbox", { name: "Project name" }).fill("Product internships")
  await page.getByRole("button", { name: "Save" }).click()
  await expect(nav.getByRole("link", { name: "Product internships" })).toBeVisible()

  await chats.getByRole("button", { name: "Remove Tighten my summary from this project" }).click()
  await expect(chats).toHaveCount(0)

  await page.getByRole("button", { name: "Project actions" }).click()
  await page.getByRole("menuitem", { name: "Delete project" }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click()
  await expect(page).toHaveURL(/\/home$/u)
  await expect(nav.getByRole("link", { name: "Product internships" })).toHaveCount(0)
  await page.goto("/cvs")
  await expect(page.getByRole("link", { name: "Product intern CV" })).toBeVisible()
})

test("Use template on the Templates page starts a CV in that template", async ({
  page,
  baseURL,
}) => {
  const headers = { origin: baseURL! }
  await logIn(page.request, `templates-${randomUUID()}@example.test`)
  await page.request.post("/api/me/name", { headers, data: { name: "Linh Nguyen" } })
  await page.request.post("/api/me/setup", { headers, data: {} })

  await page.goto("/templates")
  await expect(page.getByRole("list", { name: "Templates" }).getByRole("listitem")).toHaveCount(3)
  await page.getByRole("button", { name: "Use Modern" }).click()
  await expect(page).toHaveURL(/\/cvs\/[0-9a-f-]{36}$/u)
  await expect(page.locator('.paper-sheet[data-template="modern"]')).toBeVisible()
})
