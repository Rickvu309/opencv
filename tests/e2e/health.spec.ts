import { expect, test } from "@playwright/test"

test("/health prints ok", async ({ request }) => {
  const res = await request.get("/health")
  expect(res.status()).toBe(200)
  expect(await res.text()).toBe("ok")
})

test("/ sends a logged-out visitor to log in without console errors", async ({ page }) => {
  const errors: string[] = []
  page.on("console", (msg) => {
    // Asking /api/me while logged out answers 401 by design.
    const expected = msg.location().url.endsWith("/api/me")
    if (msg.type() === "error" && !expected) errors.push(msg.text())
  })
  page.on("pageerror", (err) => errors.push(err.message))

  await page.goto("/")
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByLabel("Email")).toBeVisible()
  expect(errors).toEqual([])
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
