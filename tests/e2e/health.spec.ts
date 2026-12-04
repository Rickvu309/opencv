import { expect, test } from "@playwright/test"

test("/health prints ok", async ({ request }) => {
  const res = await request.get("/health")
  expect(res.status()).toBe(200)
  expect(await res.text()).toBe("ok")
})

test("/ shows a logged-out visitor the landing without console errors", async ({ page }) => {
  const errors: string[] = []
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text())
  })
  page.on("pageerror", (err) => errors.push(err.message))

  const res = await page.goto("/")
  expect(res?.status()).toBe(200)
  await expect(page).toHaveTitle("opencv. Get your butt in your dream seat.")
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Get your butt")
  await page
    .getByRole("navigation", { name: "Primary" })
    .getByRole("link", { name: "Pricing" })
    .click()
  await expect(page).toHaveURL(/\/pricing$/)
  await page.getByRole("link", { name: "Start free" }).click()
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByLabel("Email")).toBeVisible()
  expect(errors.filter((e) => !e.includes("401"))).toEqual([])
})

test("/apply serves the SPA shell and /nope is a real 404", async ({ request }) => {
  const shell = await request.get("/apply")
  expect(shell.status()).toBe(200)
  expect(await shell.text()).toContain('<div id="root">')

  const missing = await request.get("/nope")
  expect(missing.status()).toBe(404)
})

test("unknown /api path is 404 JSON", async ({ request }) => {
  const res = await request.get("/api/nope")
  expect(res.status()).toBe(404)
  expect(await res.json()).toEqual({ error: "not_found" })
})

test("security headers are set on /", async ({ request }) => {
  const res = await request.get("/")
  const headers = res.headers()
  expect(headers["content-security-policy"]).toContain("default-src 'self'")
  expect(headers["strict-transport-security"]).toBeTruthy()
  expect(headers["x-content-type-options"]).toBe("nosniff")
})
