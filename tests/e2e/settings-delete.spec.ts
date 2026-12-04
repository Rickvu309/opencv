import { randomUUID } from "node:crypto"
import { type APIRequestContext, type Page, expect, test } from "@playwright/test"
import { logIn } from "./login.ts"

const DELETED = "Your account is deleted. Log in to start a new one."
const SAVED = "Your work is saved"

/** Logs a new person in, names them and saves a favorite CV that shows in the app nav. */
async function personWithCv(request: APIRequestContext, origin: string, email: string) {
  const headers = { origin }
  await logIn(request, email)
  await request.post("/api/me/name", { headers, data: { name: "Linh Nguyen" } })
  await request.post("/api/me/setup", { headers, data: {} })
  const title = `Linh private CV ${randomUUID()}`
  const created = await request.post("/api/commands/paper.create", {
    headers,
    data: { commandId: randomUUID(), input: { kind: "cv", title } },
  })
  const { paperId } = ((await created.json()) as { result: { paperId: string } }).result
  const toggled = await request.post("/api/commands/favorite.toggle", {
    headers,
    data: { commandId: randomUUID(), input: { kind: "paper", targetId: paperId, on: true } },
  })
  expect(toggled.status()).toBe(200)
  return title
}

async function openBoard(page: Page, title: string) {
  await page.goto("/paper")
  const nav = page.getByRole("navigation", { name: "App" })
  await expect(nav.getByRole("link", { name: title })).toBeVisible()
}

async function expectDeletedScreen(page: Page, title: string) {
  await expect(page).toHaveURL(/\/login/)
  await expect(page.getByText(DELETED)).toBeVisible()
  await expect(page.getByText(SAVED)).toHaveCount(0)
  await expect(page.getByRole("dialog", { name: "You’ve been logged out" })).toHaveCount(0)
  await expect(page.getByText(title)).toHaveCount(0)
}

test("deleting the account in one tab takes every other open tab to login, with nothing kept", async ({
  page,
  context,
  baseURL,
}) => {
  const title = await personWithCv(page.request, baseURL!, `linh-${randomUUID()}@example.test`)
  await openBoard(page, title)

  const settings = await context.newPage()
  await settings.goto("/settings/account")
  await settings.getByRole("button", { name: "Delete account" }).click()
  await settings.getByLabel("Type DELETE to confirm").fill("DELETE")
  await settings.getByRole("dialog").getByRole("button", { name: "Delete account" }).click()
  await expect(settings).toHaveURL(/\/login/)

  // The board tab is never focused: the deletion reaches it on its own.
  await expectDeletedScreen(page, title)
  // Its next request is a 401, and the screen still does not claim anything was saved.
  expect((await page.request.get("/api/me")).status()).toBe(401)
  await page.evaluate(() => window.dispatchEvent(new Event("focus")))
  await expect(page.getByText(SAVED)).toHaveCount(0)
  await expect(page.getByText(title)).toHaveCount(0)
})

test("a tab with no word from the deleting tab learns on its next 401 that the account is deleted", async ({
  page,
  browser,
  baseURL,
}) => {
  const title = await personWithCv(page.request, baseURL!, `linh-${randomUUID()}@example.test`)
  // Another browser holding the same session: it shares no storage with the deleting tab and
  // never gets the response that clears the cookie, like a second device.
  const { cookies } = await page.context().storageState()
  const elsewhere = await browser.newContext({ storageState: { cookies, origins: [] } })
  const other = await elsewhere.newPage()
  await openBoard(other, title)

  const res = await page.request.post("/api/account/delete", {
    headers: { origin: baseURL! },
    data: { confirm: "DELETE" },
  })
  expect(res.status()).toBe(200)

  expect((await other.request.get("/api/me")).status()).toBe(401)
  expect(await (await other.request.get("/api/account/ended")).json()).toEqual({ ended: "deleted" })
  await other.evaluate(() => window.dispatchEvent(new Event("focus")))
  await expectDeletedScreen(other, title)
  await elsewhere.close()
})

test("logging out in another tab still says the work is saved", async ({
  page,
  context,
  baseURL,
}) => {
  const title = await personWithCv(page.request, baseURL!, `linh-${randomUUID()}@example.test`)
  await openBoard(page, title)
  const second = await context.newPage()
  await second.request.post("/api/auth/sign-out", { headers: { origin: baseURL! }, data: {} })
  await page.evaluate(() => window.dispatchEvent(new Event("focus")))
  await expect(page.getByRole("dialog", { name: "You’ve been logged out" })).toBeVisible()
  await expect(page.getByText(SAVED)).toBeVisible()
})
