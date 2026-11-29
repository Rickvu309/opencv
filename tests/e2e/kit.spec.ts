import { expect, test } from "@playwright/test"

test("/dev/kit renders under the production CSP without console errors", async ({ page }) => {
  const errors: string[] = []
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text())
  })
  page.on("pageerror", (err) => errors.push(err.message))

  await page.goto("/dev/kit")
  await expect(page.getByRole("heading", { name: "Kit" })).toBeVisible()

  await page.getByRole("button", { name: "Show toast" }).click()
  await expect(page.getByText("Moved to Closed")).toBeVisible()
  const toasts = page.getByRole("region", { name: /Notifications/ })
  await expect(toasts.getByRole("button", { name: "Undo" })).toBeVisible()
  expect(errors).toEqual([])
})
