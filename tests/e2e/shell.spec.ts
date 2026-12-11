import { randomUUID } from "node:crypto"
import { type APIRequestContext, expect, test } from "@playwright/test"
import { logIn } from "./login.ts"

/** Creates a CV titled `title` for the logged-in person and adds it to their favorites. */
async function favoritePaper(
  request: APIRequestContext,
  headers: Record<string, string>,
  title: string,
) {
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
}

test("the shell opens on the start page, follows the sidebar and keeps its place", async ({
  page,
  baseURL,
}) => {
  const api = page.request
  const headers = { origin: baseURL! }
  await logIn(api, `shell-${randomUUID()}@example.test`)
  await api.post("/api/me/name", { headers, data: { name: "Linh Nguyen" } })
  await api.post("/api/me/setup", { headers, data: {} })
  const created = await api.post("/api/commands/paper.create", {
    headers,
    data: { commandId: randomUUID(), input: { kind: "cv", title: "Junior Marketing CV" } },
  })
  const { paperId } = ((await created.json()) as { result: { paperId: string } }).result
  const toggled = await api.post("/api/commands/favorite.toggle", {
    headers,
    data: { commandId: randomUUID(), input: { kind: "paper", targetId: paperId, on: true } },
  })
  expect(toggled.status()).toBe(200)

  await page.goto("/")
  await expect(page).toHaveURL(/\/home$/)
  const nav = page.getByRole("navigation", { name: "App" })
  await expect(nav.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page")
  await expect(page.getByRole("heading", { name: "Make a great CV" })).toBeVisible()

  await nav.getByRole("link", { name: "My CVs" }).click()
  await expect(page).toHaveURL(/\/cvs$/)
  await expect(page.getByRole("heading", { name: "My CVs" })).toBeVisible()
  await expect(nav.getByRole("link", { name: "Junior Marketing CV" })).toBeVisible()

  // The sidebar folds away and stays folded after a reload.
  await page.getByRole("button", { name: "Hide sidebar" }).click()
  await expect(nav).toHaveCount(0)
  await page.reload()
  await expect(nav).toHaveCount(0)
  await page.getByRole("button", { name: "Show sidebar" }).click()
  await expect(nav.getByRole("link", { name: "My CVs" })).toHaveAttribute("aria-current", "page")

  await nav.getByRole("link", { name: "Settings" }).click()
  await expect(page).toHaveURL(/\/settings\/preferences$/)
  const settings = page.getByRole("navigation", { name: "Settings" })
  await expect(settings.getByRole("link", { name: "Preferences" })).toHaveAttribute(
    "aria-current",
    "page",
  )
  await settings.getByRole("link", { name: "Back to app" }).click()
  await expect(page).toHaveURL(/\/cvs$/)
})

test("the next person on the same tab never sees the last person's favorites", async ({
  page,
  baseURL,
}) => {
  const headers = { origin: baseURL! }
  const secret = `Alice private CV ${randomUUID()}`
  await logIn(page.request, `alice-${randomUUID()}@example.test`)
  await page.request.post("/api/me/name", { headers, data: { name: "Alice Tran" } })
  await page.request.post("/api/me/setup", { headers, data: {} })
  await favoritePaper(page.request, headers, secret)

  await page.goto("/apply")
  const nav = page.getByRole("navigation", { name: "App" })
  await expect(nav.getByRole("link", { name: secret })).toBeVisible()
  await nav.getByRole("link", { name: "Settings" }).click()
  await page
    .getByRole("navigation", { name: "Settings" })
    .getByRole("link", { name: "Account" })
    .click()
  await page.getByRole("button", { name: "Log out" }).click()
  await expect(page).toHaveURL(/\/login/)

  // Every DOM change is recorded before the browser can paint it, so a frame that shows the
  // secret, however short, is caught. The tab never reloads, so the observer sees all of it.
  await page.evaluate((text) => {
    const w = window as unknown as { leaked: string[] }
    w.leaked = []
    new MutationObserver(() => {
      if (document.body.textContent?.includes(text)) w.leaked.push(location.pathname)
    }).observe(document, { subtree: true, childList: true, characterData: true })
  }, secret)
  // A slow answer for the next person would leave any cached list on screen while it loads.
  await page.route("**/api/favorites", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_000))
    await route.continue()
  })

  const bob = `bob-${randomUUID()}@example.test`
  await page.getByLabel("Email").fill(bob)
  await page.getByRole("button", { name: "Continue with email" }).click()
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible()
  let code: string | undefined
  await expect
    .poll(async () => {
      const res = await page.request.get(`/api/dev/outbox?to=${encodeURIComponent(bob)}`)
      code = ((await res.json()) as { code: string | null }[])[0]?.code ?? undefined
      return code
    })
    .toMatch(/^\d{6}$/)
  await page.getByLabel("6-digit code").fill(code!)
  await page.getByLabel("Full name").fill("Bao Le")
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page).toHaveURL(/\/home$/)
  await expect(nav.getByText("Bao Le")).toBeVisible()
  await expect(page.getByRole("dialog", { name: "You’ve been logged out" })).toHaveCount(0)
  await page.waitForResponse("**/api/favorites")
  await expect(nav.getByRole("link", { name: secret })).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { leaked?: string[] }).leaked)).toEqual([])
})

test("a tab left open checks who is logged in when it comes back, and never mixes two people", async ({
  page,
  context,
  baseURL,
}) => {
  const headers = { origin: baseURL! }
  const aliceCv = `Alice private CV ${randomUUID()}`
  const baoCv = `Bao CV ${randomUUID()}`
  await logIn(page.request, `alice-${randomUUID()}@example.test`)
  await page.request.post("/api/me/name", { headers, data: { name: "Alice Tran" } })
  await page.request.post("/api/me/setup", { headers, data: {} })
  await favoritePaper(page.request, headers, aliceCv)

  await page.goto("/cvs")
  const nav = page.getByRole("navigation", { name: "App" })
  await expect(nav.getByText("Alice Tran")).toBeVisible()
  await expect(nav.getByRole("link", { name: aliceCv })).toBeVisible()
  // Records any frame that shows Alice's name next to Bao's favorite, or Alice's CV under Bao's name.
  await page.evaluate(
    ([alice, bao]) => {
      const w = window as unknown as { mixed: string[] }
      w.mixed = []
      new MutationObserver(() => {
        const text = document.body.textContent ?? ""
        if (text.includes("Alice Tran") && text.includes(bao)) w.mixed.push("alice-with-bao")
        if (text.includes("Bao Le") && text.includes(alice)) w.mixed.push("bao-with-alice")
      }).observe(document, { subtree: true, childList: true, characterData: true })
    },
    [aliceCv, baoCv] as const,
  )

  // Bao logs in from a second tab. The cookie changes for both tabs and the first is not told.
  const second = await context.newPage()
  await logIn(second.request, `bao-${randomUUID()}@example.test`)
  await second.request.post("/api/me/name", { headers, data: { name: "Bao Le" } })
  await second.request.post("/api/me/setup", { headers, data: {} })
  await favoritePaper(second.request, headers, baoCv)

  await page.bringToFront()
  await page.evaluate(() => {
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))
    window.dispatchEvent(new Event("focus"))
  })
  await expect(nav.getByText("Bao Le")).toBeVisible()
  await expect(nav.getByRole("link", { name: baoCv })).toBeVisible()
  await expect(page).toHaveURL(/\/home$/)
  await expect(nav.getByText("Alice Tran")).toHaveCount(0)
  await expect(nav.getByRole("link", { name: aliceCv })).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { mixed: string[] }).mixed)).toEqual([])
})
